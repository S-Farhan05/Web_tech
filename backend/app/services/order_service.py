from datetime import UTC, datetime
from decimal import Decimal

from sqlalchemy import func, or_, select, text
from sqlalchemy.orm import Session, joinedload, selectinload

from app.core.config import get_settings
from app.core.errors import ConflictError, InsufficientStockError, NotFoundError
from app.db.helpers import escape_like
from app.models.inventory import Inventory
from app.models.order import Order
from app.models.order_item import OrderItem
from app.models.product import Product
from app.schemas.order import (
    OrderCreate,
    OrderItemOut,
    OrderListResponse,
    OrderOut,
    OrderSummaryOut,
)


def to_order_out(order: Order) -> OrderOut:
    items = [
        OrderItemOut(
            id=item.id,
            product_id=item.product_id,
            product_sku=item.product.sku,
            product_name=item.product.name,
            quantity=item.quantity,
            unit_price=item.unit_price,
            line_total=item.line_total,
        )
        for item in sorted(order.items, key=lambda i: i.id)
    ]
    return OrderOut(
        id=order.id,
        order_number=order.order_number,
        customer_name=order.customer_name,
        customer_contact=order.customer_contact,
        status=order.status,
        total_amount=order.total_amount,
        created_by=order.created_by,
        created_at=order.created_at,
        updated_at=order.updated_at,
        completed_at=order.completed_at,
        cancelled_at=order.cancelled_at,
        items=items,
    )


def _load_order_detail(db: Session, order_id: int) -> Order | None:
    return db.scalar(
        select(Order)
        .options(joinedload(Order.items).joinedload(OrderItem.product))
        .where(Order.id == order_id)
    )


def place_order(db: Session, user_id: int, payload: OrderCreate) -> OrderOut:
    merged: dict[int, int] = {}
    for item in payload.items:
        merged[item.product_id] = merged.get(item.product_id, 0) + item.quantity
    sorted_product_ids = sorted(merged.keys())

    try:
        # Lock inventory rows strictly in ascending product_id order to prevent deadlocks.
        locked_inventories = list(
            db.scalars(
                select(Inventory)
                .where(Inventory.product_id.in_(sorted_product_ids))
                .order_by(Inventory.product_id.asc())
                .with_for_update()
            )
        )
        inv_by_pid = {inv.product_id: inv for inv in locked_inventories}

        products = list(
            db.scalars(select(Product).where(Product.id.in_(sorted_product_ids)))
        )
        prod_by_pid = {p.id: p for p in products}

        for pid in sorted_product_ids:
            if pid not in prod_by_pid or pid not in inv_by_pid:
                raise NotFoundError(f"Product {pid} not found.")

        for pid in sorted_product_ids:
            product = prod_by_pid[pid]
            if not product.is_active:
                raise ConflictError(
                    f"Product '{product.name}' is inactive and cannot be ordered.",
                    code="inactive_product",
                )

        short_items = []
        for pid in sorted_product_ids:
            requested = merged[pid]
            available = inv_by_pid[pid].quantity_on_hand
            if available < requested:
                product = prod_by_pid[pid]
                short_items.append(
                    {
                        "product_id": pid,
                        "sku": product.sku,
                        "name": product.name,
                        "requested": requested,
                        "available": available,
                    }
                )
        if short_items:
            raise InsufficientStockError(short_items)

        next_order_id = db.execute(
            text("SELECT nextval(pg_get_serial_sequence('orders', 'id'))")
        ).scalar_one()

        total_amount = Decimal("0.00")
        order_items: list[OrderItem] = []
        for pid in sorted_product_ids:
            qty = merged[pid]
            unit_price = prod_by_pid[pid].price.quantize(Decimal("0.01"))
            line_total = (unit_price * qty).quantize(Decimal("0.01"))
            total_amount += line_total

            inv_by_pid[pid].quantity_on_hand -= qty
            order_items.append(
                OrderItem(
                    product_id=pid,
                    quantity=qty,
                    unit_price=unit_price,
                    line_total=line_total,
                )
            )

        order = Order(
            id=next_order_id,
            order_number=f"ORD{next_order_id:06d}",
            customer_name=payload.customer_name,
            customer_contact=payload.customer_contact,
            status="pending",
            total_amount=total_amount,
            created_by=user_id,
            items=order_items,
        )
        db.add(order)
        db.commit()

        loaded = _load_order_detail(db, order.id)
        assert loaded is not None
        return to_order_out(loaded)
    except Exception:
        db.rollback()
        raise


def list_orders(
    db: Session,
    *,
    status: str | None = None,
    search: str | None = None,
    page: int = 1,
    page_size: int | None = None,
) -> OrderListResponse:
    effective_page_size = page_size or get_settings().DEFAULT_PAGE_SIZE

    stmt = select(Order)
    if status is not None:
        stmt = stmt.where(Order.status == status)
    if search and search.strip():
        pattern = f"%{escape_like(search.strip())}%"
        stmt = stmt.where(
            or_(
                Order.order_number.ilike(pattern, escape="\\"),
                Order.customer_name.ilike(pattern, escape="\\"),
            )
        )

    total = (
        db.scalar(
            select(func.count()).select_from(
                stmt.with_only_columns(Order.id).order_by(None).subquery()
            )
        )
        or 0
    )

    rows = list(
        db.scalars(
            stmt.options(selectinload(Order.items))
            .order_by(Order.created_at.desc(), Order.id.desc())
            .offset((page - 1) * effective_page_size)
            .limit(effective_page_size)
        )
    )

    return OrderListResponse(
        items=[
            OrderSummaryOut(
                id=order.id,
                order_number=order.order_number,
                customer_name=order.customer_name,
                customer_contact=order.customer_contact,
                status=order.status,
                total_amount=order.total_amount,
                item_count=len(order.items),
                created_at=order.created_at,
            )
            for order in rows
        ],
        total=total,
        page=page,
        page_size=effective_page_size,
    )


def get_order_by_id(db: Session, order_id: int) -> OrderOut:
    order = _load_order_detail(db, order_id)
    if not order:
        raise NotFoundError("Order not found.")
    return to_order_out(order)


def complete_order(db: Session, order_id: int) -> OrderOut:
    try:
        order = db.scalar(
            select(Order).where(Order.id == order_id).with_for_update()
        )
        if not order:
            raise NotFoundError("Order not found.")
        if order.status != "pending":
            raise ConflictError(
                f"Cannot complete an order with status '{order.status}'.",
                code="invalid_order_transition",
            )

        order.status = "completed"
        order.completed_at = datetime.now(UTC)
        db.commit()

        loaded = _load_order_detail(db, order_id)
        assert loaded is not None
        return to_order_out(loaded)
    except Exception:
        db.rollback()
        raise


def cancel_order(db: Session, order_id: int) -> OrderOut:
    try:
        # Lock order row first, then inventory rows in ascending product_id order.
        order = db.scalar(
            select(Order).where(Order.id == order_id).with_for_update()
        )
        if not order:
            raise NotFoundError("Order not found.")
        if order.status != "pending":
            raise ConflictError(
                f"Cannot cancel an order with status '{order.status}'.",
                code="invalid_order_transition",
            )

        items = list(
            db.scalars(
                select(OrderItem)
                .where(OrderItem.order_id == order.id)
                .order_by(OrderItem.product_id.asc())
            )
        )
        product_ids = [item.product_id for item in items]
        locked_inventories = list(
            db.scalars(
                select(Inventory)
                .where(Inventory.product_id.in_(product_ids))
                .order_by(Inventory.product_id.asc())
                .with_for_update()
            )
        )
        inv_by_pid = {inv.product_id: inv for inv in locked_inventories}

        for item in items:
            inv_by_pid[item.product_id].quantity_on_hand += item.quantity

        order.status = "cancelled"
        order.cancelled_at = datetime.now(UTC)
        db.commit()

        loaded = _load_order_detail(db, order_id)
        assert loaded is not None
        return to_order_out(loaded)
    except Exception:
        db.rollback()
        raise
