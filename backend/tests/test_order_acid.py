import threading
from concurrent.futures import ThreadPoolExecutor
from decimal import Decimal

import pytest
from sqlalchemy import event, func, select
from sqlalchemy.orm import Session, sessionmaker

from app.core.errors import ConflictError, InsufficientStockError
from app.models.category import Category
from app.models.inventory import Inventory
from app.models.order import Order
from app.models.order_item import OrderItem
from app.models.product import Product
from app.models.user import User
from app.schemas.order import OrderCreate, OrderItemCreate
from app.services.order_service import cancel_order, complete_order, place_order


def _seed_user_and_products(
    session_factory: sessionmaker[Session], stocks: list[int]
) -> tuple[int, list[int]]:
    with session_factory() as db:
        user = User(
            email="acid@stockflow.local",
            password_hash="hash",
            full_name="ACID Tester",
            role="administrator",
            is_active=True,
        )
        cat = Category(name="ACID Category")
        db.add_all([user, cat])
        db.flush()

        pids: list[int] = []
        for idx, qty in enumerate(stocks, start=1):
            product = Product(
                sku=f"ACID-{idx}",
                name=f"ACID Product {idx}",
                category_id=cat.id,
                price=Decimal("10.00"),
                low_stock_threshold=1,
                is_active=True,
            )
            db.add(product)
            db.flush()
            db.add(Inventory(product_id=product.id, quantity_on_hand=qty))
            pids.append(product.id)

        db.commit()
        return user.id, pids


def test_atomicity_mid_place_order_failure_rolls_back(
    test_session_factory: sessionmaker[Session],
) -> None:
    user_id, pids = _seed_user_and_products(test_session_factory, [10])
    pid = pids[0]

    with test_session_factory() as db:
        @event.listens_for(db, "after_flush")
        def fail_after_flush(_session, _flush_context):
            raise RuntimeError("Simulated crash after stock deduction and order insert")

        with pytest.raises(RuntimeError, match="Simulated crash"):
            place_order(
                db,
                user_id,
                OrderCreate(
                    customer_name="Crash Test",
                    items=[OrderItemCreate(product_id=pid, quantity=4)],
                ),
            )

    with test_session_factory() as verify_db:
        assert verify_db.scalar(select(func.count()).select_from(Order)) == 0
        assert verify_db.scalar(select(func.count()).select_from(OrderItem)) == 0
        inv = verify_db.get(Inventory, pid)
        assert inv is not None
        assert inv.quantity_on_hand == 10


def test_atomicity_mid_cancel_order_failure_rolls_back(
    test_session_factory: sessionmaker[Session],
) -> None:
    user_id, pids = _seed_user_and_products(test_session_factory, [10])
    pid = pids[0]

    with test_session_factory() as db:
        order = place_order(
            db,
            user_id,
            OrderCreate(
                customer_name="Cancel Crash",
                items=[OrderItemCreate(product_id=pid, quantity=3)],
            ),
        )

    with test_session_factory() as db:
        @event.listens_for(db, "after_flush")
        def fail_after_flush(_session, _flush_context):
            raise RuntimeError("Simulated crash mid cancellation")

        with pytest.raises(RuntimeError, match="Simulated crash"):
            cancel_order(db, order.id)

    with test_session_factory() as verify_db:
        saved_order = verify_db.get(Order, order.id)
        assert saved_order is not None
        assert saved_order.status == "pending"
        assert saved_order.cancelled_at is None
        inv = verify_db.get(Inventory, pid)
        assert inv is not None
        assert inv.quantity_on_hand == 7


def test_isolation_two_simultaneous_orders_for_last_unit(
    test_session_factory: sessionmaker[Session],
) -> None:
    user_id, pids = _seed_user_and_products(test_session_factory, [1])
    pid = pids[0]
    barrier = threading.Barrier(2)

    def attempt_order(name: str) -> str:
        with test_session_factory() as db:
            barrier.wait(timeout=5)
            try:
                place_order(
                    db,
                    user_id,
                    OrderCreate(
                        customer_name=name,
                        items=[OrderItemCreate(product_id=pid, quantity=1)],
                    ),
                )
                return "success"
            except InsufficientStockError:
                return "insufficient_stock"

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(attempt_order, ["Buyer A", "Buyer B"]))

    assert sorted(results) == ["insufficient_stock", "success"]

    with test_session_factory() as verify_db:
        assert verify_db.scalar(select(func.count()).select_from(Order)) == 1
        inv = verify_db.get(Inventory, pid)
        assert inv is not None
        assert inv.quantity_on_hand == 0


def test_isolation_many_concurrent_orders_for_ten_units(
    test_session_factory: sessionmaker[Session],
) -> None:
    user_id, pids = _seed_user_and_products(test_session_factory, [10])
    pid = pids[0]
    total_requests = 15
    barrier = threading.Barrier(total_requests)

    def attempt_order(idx: int) -> str:
        with test_session_factory() as db:
            barrier.wait(timeout=10)
            try:
                place_order(
                    db,
                    user_id,
                    OrderCreate(
                        customer_name=f"Buyer {idx}",
                        items=[OrderItemCreate(product_id=pid, quantity=1)],
                    ),
                )
                return "success"
            except InsufficientStockError:
                return "insufficient_stock"

    with ThreadPoolExecutor(max_workers=total_requests) as pool:
        results = list(pool.map(attempt_order, range(total_requests)))

    assert results.count("success") == 10
    assert results.count("insufficient_stock") == 5

    with test_session_factory() as verify_db:
        assert verify_db.scalar(select(func.count()).select_from(Order)) == 10
        inv = verify_db.get(Inventory, pid)
        assert inv is not None
        assert inv.quantity_on_hand == 0


def test_isolation_two_simultaneous_cancellations(
    test_session_factory: sessionmaker[Session],
) -> None:
    user_id, pids = _seed_user_and_products(test_session_factory, [10])
    pid = pids[0]

    with test_session_factory() as db:
        order = place_order(
            db,
            user_id,
            OrderCreate(
                customer_name="Double Cancel",
                items=[OrderItemCreate(product_id=pid, quantity=4)],
            ),
        )

    barrier = threading.Barrier(2)

    def attempt_cancel(_idx: int) -> str:
        with test_session_factory() as db:
            barrier.wait(timeout=5)
            try:
                cancel_order(db, order.id)
                return "cancelled"
            except ConflictError as exc:
                return exc.code

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(attempt_cancel, [1, 2]))

    assert sorted(results) == ["cancelled", "invalid_order_transition"]

    with test_session_factory() as verify_db:
        saved_order = verify_db.get(Order, order.id)
        assert saved_order is not None
        assert saved_order.status == "cancelled"
        inv = verify_db.get(Inventory, pid)
        assert inv is not None
        assert inv.quantity_on_hand == 10


def test_isolation_opposite_product_ordering_no_deadlock(
    test_session_factory: sessionmaker[Session],
) -> None:
    user_id, pids = _seed_user_and_products(test_session_factory, [50, 50])
    p1, p2 = pids
    workers = 10
    barrier = threading.Barrier(workers)

    def place_opposing(idx: int) -> str:
        items = (
            [OrderItemCreate(product_id=p1, quantity=1), OrderItemCreate(product_id=p2, quantity=1)]
            if idx % 2 == 0
            else [
                OrderItemCreate(product_id=p2, quantity=1),
                OrderItemCreate(product_id=p1, quantity=1),
            ]
        )
        with test_session_factory() as db:
            barrier.wait(timeout=10)
            place_order(
                db,
                user_id,
                OrderCreate(customer_name=f"Deadlock Free {idx}", items=items),
            )
            return "ok"

    with ThreadPoolExecutor(max_workers=workers) as pool:
        results = list(pool.map(place_opposing, range(workers)))

    assert results == ["ok"] * workers

    with test_session_factory() as verify_db:
        assert verify_db.get(Inventory, p1).quantity_on_hand == 40
        assert verify_db.get(Inventory, p2).quantity_on_hand == 40


def test_isolation_simultaneous_cancel_and_complete(
    test_session_factory: sessionmaker[Session],
) -> None:
    user_id, pids = _seed_user_and_products(test_session_factory, [10])
    pid = pids[0]

    with test_session_factory() as db:
        order = place_order(
            db,
            user_id,
            OrderCreate(
                customer_name="Cancel vs Complete",
                items=[OrderItemCreate(product_id=pid, quantity=3)],
            ),
        )

    barrier = threading.Barrier(2)

    def run_action(action: str) -> str:
        with test_session_factory() as db:
            barrier.wait(timeout=5)
            try:
                if action == "cancel":
                    cancel_order(db, order.id)
                    return "cancelled"
                complete_order(db, order.id)
                return "completed"
            except ConflictError:
                return "conflict"

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(run_action, ["cancel", "complete"]))

    assert results.count("conflict") == 1
    winner = [r for r in results if r != "conflict"][0]
    assert winner in {"cancelled", "completed"}

    with test_session_factory() as verify_db:
        saved_order = verify_db.get(Order, order.id)
        assert saved_order is not None
        assert saved_order.status == winner
        inv = verify_db.get(Inventory, pid)
        assert inv is not None
        expected_stock = 10 if winner == "cancelled" else 7
        assert inv.quantity_on_hand == expected_stock
