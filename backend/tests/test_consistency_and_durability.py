import ast
from decimal import Decimal
from pathlib import Path

from fastapi.testclient import TestClient
from sqlalchemy import select, text
from sqlalchemy.orm import Session, sessionmaker

from app.db.session import build_engine, get_db
from app.main import create_app
from app.models.inventory import Inventory
from app.models.order import Order

APP_DIR = Path(__file__).resolve().parents[1] / "app"


def test_consistency_order_totals_and_non_negative_stock_after_mixed_operations(
    client: TestClient, auth_headers: dict[str, str], db_session: Session
) -> None:
    cat = client.post(
        "/api/categories", json={"name": "Mixed Ops"}, headers=auth_headers
    ).json()

    products = []
    for sku, price, qty in [
        ("MIX-1", "12.50", 20),
        ("MIX-2", "7.25", 15),
        ("MIX-3", "99.99", 5),
    ]:
        res = client.post(
            "/api/products",
            json={
                "sku": sku,
                "name": f"Product {sku}",
                "category_id": cat["id"],
                "price": price,
                "low_stock_threshold": 2,
                "initial_quantity": qty,
            },
            headers=auth_headers,
        )
        assert res.status_code == 201
        products.append(res.json())

    p1, p2, p3 = products

    o1 = client.post(
        "/api/orders",
        json={
            "customer_name": "Cust A",
            "items": [
                {"product_id": p1["id"], "quantity": 3},
                {"product_id": p2["id"], "quantity": 2},
            ],
        },
        headers=auth_headers,
    ).json()
    o2 = client.post(
        "/api/orders",
        json={
            "customer_name": "Cust B",
            "items": [
                {"product_id": p1["id"], "quantity": 1},
                {"product_id": p3["id"], "quantity": 2},
            ],
        },
        headers=auth_headers,
    ).json()

    assert client.post(f"/api/orders/{o1['id']}/complete", headers=auth_headers).status_code == 200
    assert client.post(f"/api/orders/{o2['id']}/cancel", headers=auth_headers).status_code == 200

    failed = client.post(
        "/api/orders",
        json={
            "customer_name": "Cust C",
            "items": [{"product_id": p3["id"], "quantity": 10}],
        },
        headers=auth_headers,
    )
    assert failed.status_code == 409

    assert client.post(
        f"/api/products/{p2['id']}/stock_adjustment",
        json={"adjustment": -5},
        headers=auth_headers,
    ).status_code == 200
    assert client.post(
        f"/api/products/{p3['id']}/stock_adjustment",
        json={"adjustment": 4},
        headers=auth_headers,
    ).status_code == 200

    o4 = client.post(
        "/api/orders",
        json={
            "customer_name": "Cust D",
            "items": [
                {"product_id": p2["id"], "quantity": 2},
                {"product_id": p3["id"], "quantity": 3},
            ],
        },
        headers=auth_headers,
    )
    assert o4.status_code == 201

    db_session.expire_all()
    orders = list(db_session.scalars(select(Order)))
    assert len(orders) == 3
    for order in orders:
        line_sum = Decimal("0.00")
        for item in order.items:
            assert item.line_total == (item.unit_price * item.quantity).quantize(
                Decimal("0.01")
            )
            line_sum += item.line_total
        assert order.total_amount == line_sum

    inventories = list(db_session.scalars(select(Inventory)))
    assert all(inv.quantity_on_hand >= 0 for inv in inventories)


def test_consistency_price_change_does_not_alter_existing_orders(
    client: TestClient, auth_headers: dict[str, str]
) -> None:
    cat = client.post(
        "/api/categories", json={"name": "Snapshot"}, headers=auth_headers
    ).json()
    product = client.post(
        "/api/products",
        json={
            "sku": "SNAP-1",
            "name": "Snapshot Item",
            "category_id": cat["id"],
            "price": "19.99",
            "low_stock_threshold": 1,
            "initial_quantity": 10,
        },
        headers=auth_headers,
    ).json()

    first_order = client.post(
        "/api/orders",
        json={
            "customer_name": "Early Buyer",
            "items": [{"product_id": product["id"], "quantity": 2}],
        },
        headers=auth_headers,
    ).json()
    assert first_order["total_amount"] == "39.98"

    update_res = client.put(
        f"/api/products/{product['id']}",
        json={
            "sku": "SNAP-1",
            "name": "Snapshot Item",
            "category_id": cat["id"],
            "price": "49.50",
            "low_stock_threshold": 1,
        },
        headers=auth_headers,
    )
    assert update_res.status_code == 200

    second_order = client.post(
        "/api/orders",
        json={
            "customer_name": "Later Buyer",
            "items": [{"product_id": product["id"], "quantity": 2}],
        },
        headers=auth_headers,
    ).json()
    assert second_order["total_amount"] == "99.00"

    reloaded_first = client.get(
        f"/api/orders/{first_order['id']}", headers=auth_headers
    ).json()
    assert reloaded_first["total_amount"] == "39.98"
    assert reloaded_first["items"][0]["unit_price"] == "19.99"
    assert reloaded_first["items"][0]["line_total"] == "39.98"


def test_durability_postgresql_settings_and_service_transaction_boundaries(
    db_session: Session,
) -> None:
    assert db_session.execute(text("SHOW fsync")).scalar_one() == "on"
    assert db_session.execute(text("SHOW synchronous_commit")).scalar_one() in {
        "on",
        "remote_apply",
        "remote_write",
        "local",
    }

    for route_file in (APP_DIR / "routes").glob("*.py"):
        tree = ast.parse(route_file.read_text(encoding="utf-8"))
        for node in ast.walk(tree):
            if isinstance(node, ast.Attribute):
                assert node.attr not in {"commit", "rollback"}, (
                    f"Route {route_file.name} must not call .{node.attr}()"
                )

    required_tx_services = {
        "category_service.py": {"create_category"},
        "product_service.py": {"create_product", "update_product", "deactivate_product"},
        "inventory_service.py": {"adjust_stock"},
        "order_service.py": {"place_order", "complete_order", "cancel_order"},
    }
    for filename, fn_names in required_tx_services.items():
        tree = ast.parse((APP_DIR / "services" / filename).read_text(encoding="utf-8"))
        defs = {
            node.name: node
            for node in tree.body
            if isinstance(node, ast.FunctionDef)
        }
        for fn_name in fn_names:
            fn_node = defs[fn_name]
            attrs = {
                node.attr for node in ast.walk(fn_node) if isinstance(node, ast.Attribute)
            }
            assert "commit" in attrs, f"{filename}:{fn_name} must call commit()"
            assert "rollback" in attrs, f"{filename}:{fn_name} must call rollback()"


def test_durability_persists_across_fresh_app_and_engine(
    client: TestClient,
    auth_headers: dict[str, str],
    test_engine,
) -> None:
    cat = client.post(
        "/api/categories", json={"name": "Durable"}, headers=auth_headers
    ).json()
    product = client.post(
        "/api/products",
        json={
            "sku": "DUR-1",
            "name": "Durable Drive",
            "category_id": cat["id"],
            "price": "55.00",
            "low_stock_threshold": 2,
            "initial_quantity": 8,
        },
        headers=auth_headers,
    ).json()

    created_order = client.post(
        "/api/orders",
        json={
            "customer_name": "Persistence Check",
            "items": [{"product_id": product["id"], "quantity": 3}],
        },
        headers=auth_headers,
    ).json()

    # Build a completely fresh FastAPI app and engine pool simulating a backend restart.
    fresh_engine = build_engine(test_engine.url.render_as_string(hide_password=False))
    fresh_factory = sessionmaker(bind=fresh_engine, autoflush=False, autocommit=False)
    fresh_app = create_app()

    def override_fresh_db():
        session = fresh_factory()
        try:
            yield session
        finally:
            session.close()

    fresh_app.dependency_overrides[get_db] = override_fresh_db
    try:
        with TestClient(fresh_app) as fresh_client:
            order_res = fresh_client.get(
                f"/api/orders/{created_order['id']}", headers=auth_headers
            )
            assert order_res.status_code == 200
            assert order_res.json()["order_number"] == created_order["order_number"]
            assert order_res.json()["total_amount"] == "165.00"

            prod_res = fresh_client.get(
                f"/api/products/{product['id']}", headers=auth_headers
            )
            assert prod_res.status_code == 200
            assert prod_res.json()["quantity_on_hand"] == 5
    finally:
        fresh_app.dependency_overrides.clear()
        fresh_engine.dispose()
