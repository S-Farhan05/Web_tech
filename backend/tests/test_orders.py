from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.order import Order
from app.models.order_item import OrderItem


def _seed_products(client: TestClient, auth_headers: dict[str, str]) -> list[dict]:
    cat = client.post(
        "/api/categories", json={"name": "General"}, headers=auth_headers
    ).json()
    items = [
        ("SKU-A", "Item A", "10.50", 10),
        ("SKU-B", "Item B", "25.00", 5),
        ("SKU-C", "Item C", "5.00", 2),
    ]
    created = []
    for sku, name, price, qty in items:
        res = client.post(
            "/api/products",
            json={
                "sku": sku,
                "name": name,
                "category_id": cat["id"],
                "price": price,
                "low_stock_threshold": 2,
                "initial_quantity": qty,
            },
            headers=auth_headers,
        )
        assert res.status_code == 201
        created.append(res.json())
    return created


def test_place_order_requires_auth(client: TestClient) -> None:
    res = client.post(
        "/api/orders",
        json={"customer_name": "Alice", "items": [{"product_id": 1, "quantity": 1}]},
    )
    assert res.status_code == 401


def test_place_order_merges_duplicates_calculates_total_and_deducts_stock(
    client: TestClient, auth_headers: dict[str, str]
) -> None:
    products = _seed_products(client, auth_headers)
    p1, p2 = products[0], products[1]

    res = client.post(
        "/api/orders",
        json={
            "customer_name": "  Alice Smith ",
            "customer_contact": "alice@example.com",
            "items": [
                {"product_id": p2["id"], "quantity": 2},
                {"product_id": p1["id"], "quantity": 1},
                {"product_id": p1["id"], "quantity": 2},
            ],
        },
        headers=auth_headers,
    )
    assert res.status_code == 201
    body = res.json()
    assert body["order_number"].startswith("ORD")
    assert body["customer_name"] == "Alice Smith"
    assert body["status"] == "pending"
    assert body["total_amount"] == "81.50"
    assert len(body["items"]) == 2

    qty_by_pid = {item["product_id"]: item["quantity"] for item in body["items"]}
    assert qty_by_pid == {p1["id"]: 3, p2["id"]: 2}

    stock_p1 = client.get(f"/api/products/{p1['id']}", headers=auth_headers).json()
    stock_p2 = client.get(f"/api/products/{p2['id']}", headers=auth_headers).json()
    assert stock_p1["quantity_on_hand"] == 7
    assert stock_p2["quantity_on_hand"] == 3


def test_place_order_insufficient_stock_rolls_back_all_changes(
    client: TestClient, auth_headers: dict[str, str], db_session: Session
) -> None:
    products = _seed_products(client, auth_headers)
    p1, p2, p3 = products

    res = client.post(
        "/api/orders",
        json={
            "customer_name": "Bob",
            "items": [
                {"product_id": p1["id"], "quantity": 2},
                {"product_id": p2["id"], "quantity": 1},
                {"product_id": p3["id"], "quantity": 5},
            ],
        },
        headers=auth_headers,
    )
    assert res.status_code == 409
    body = res.json()
    assert body["code"] == "insufficient_stock"
    assert body["details"]["items"] == [
        {
            "product_id": p3["id"],
            "sku": "SKU-C",
            "name": "Item C",
            "requested": 5,
            "available": 2,
        }
    ]

    assert db_session.scalar(select(func.count()).select_from(Order)) == 0
    assert db_session.scalar(select(func.count()).select_from(OrderItem)) == 0
    for pid, expected_qty in [(p1["id"], 10), (p2["id"], 5), (p3["id"], 2)]:
        stock = client.get(f"/api/products/{pid}", headers=auth_headers).json()
        assert stock["quantity_on_hand"] == expected_qty


def test_place_order_rejects_inactive_and_missing_products(
    client: TestClient, auth_headers: dict[str, str]
) -> None:
    products = _seed_products(client, auth_headers)
    p1 = products[0]
    client.delete(f"/api/products/{p1['id']}", headers=auth_headers)

    inactive_res = client.post(
        "/api/orders",
        json={
            "customer_name": "Carol",
            "items": [{"product_id": p1["id"], "quantity": 1}],
        },
        headers=auth_headers,
    )
    assert inactive_res.status_code == 409
    assert inactive_res.json()["code"] == "inactive_product"

    missing_res = client.post(
        "/api/orders",
        json={
            "customer_name": "Carol",
            "items": [{"product_id": 99999, "quantity": 1}],
        },
        headers=auth_headers,
    )
    assert missing_res.status_code == 404


def test_place_order_validates_shape(
    client: TestClient, auth_headers: dict[str, str]
) -> None:
    assert (
        client.post(
            "/api/orders",
            json={"customer_name": "   ", "items": [{"product_id": 1, "quantity": 1}]},
            headers=auth_headers,
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/api/orders",
            json={"customer_name": "Dan", "items": []},
            headers=auth_headers,
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/api/orders",
            json={"customer_name": "Dan", "items": [{"product_id": 1, "quantity": 0}]},
            headers=auth_headers,
        ).status_code
        == 422
    )


def test_list_orders_filter_search_pagination_and_detail(
    client: TestClient, auth_headers: dict[str, str], db_session: Session
) -> None:
    products = _seed_products(client, auth_headers)
    p1, p2 = products[0], products[1]

    o1 = client.post(
        "/api/orders",
        json={
            "customer_name": "Alpha Customer",
            "items": [{"product_id": p1["id"], "quantity": 1}],
        },
        headers=auth_headers,
    ).json()
    o2 = client.post(
        "/api/orders",
        json={
            "customer_name": "Beta Buyer",
            "items": [
                {"product_id": p1["id"], "quantity": 1},
                {"product_id": p2["id"], "quantity": 1},
            ],
        },
        headers=auth_headers,
    ).json()

    order_row = db_session.get(Order, o1["id"])
    assert order_row is not None
    order_row.status = "completed"
    db_session.commit()

    all_orders = client.get("/api/orders", headers=auth_headers)
    assert all_orders.status_code == 200
    assert all_orders.json()["total"] == 2
    assert [o["id"] for o in all_orders.json()["items"]] == [o2["id"], o1["id"]]
    assert all_orders.json()["items"][0]["item_count"] == 2

    only_completed = client.get("/api/orders?status=completed", headers=auth_headers)
    assert [o["id"] for o in only_completed.json()["items"]] == [o1["id"]]

    by_num = client.get(
        f"/api/orders?search={o2['order_number'].lower()}", headers=auth_headers
    )
    assert [o["id"] for o in by_num.json()["items"]] == [o2["id"]]

    by_customer = client.get("/api/orders?search=alpha", headers=auth_headers)
    assert [o["id"] for o in by_customer.json()["items"]] == [o1["id"]]

    paged = client.get("/api/orders?page=2&page_size=1", headers=auth_headers)
    assert paged.json()["total"] == 2
    assert [o["id"] for o in paged.json()["items"]] == [o1["id"]]

    bad_status = client.get("/api/orders?status=invalid", headers=auth_headers)
    assert bad_status.status_code == 422

    detail = client.get(f"/api/orders/{o2['id']}", headers=auth_headers)
    assert detail.status_code == 200
    assert len(detail.json()["items"]) == 2

    missing = client.get("/api/orders/99999", headers=auth_headers)
    assert missing.status_code == 404


def test_complete_and_cancel_order_lifecycle(
    client: TestClient, auth_headers: dict[str, str]
) -> None:
    products = _seed_products(client, auth_headers)
    p1, p2 = products[0], products[1]

    o1 = client.post(
        "/api/orders",
        json={
            "customer_name": "Customer One",
            "items": [{"product_id": p1["id"], "quantity": 3}],
        },
        headers=auth_headers,
    ).json()
    o2 = client.post(
        "/api/orders",
        json={
            "customer_name": "Customer Two",
            "items": [
                {"product_id": p1["id"], "quantity": 2},
                {"product_id": p2["id"], "quantity": 1},
            ],
        },
        headers=auth_headers,
    ).json()

    assert client.get(f"/api/products/{p1['id']}", headers=auth_headers).json()[
        "quantity_on_hand"
    ] == 5

    completed = client.post(f"/api/orders/{o1['id']}/complete", headers=auth_headers)
    assert completed.status_code == 200
    c_body = completed.json()
    assert c_body["status"] == "completed"
    assert c_body["completed_at"] is not None
    assert c_body["cancelled_at"] is None
    assert client.get(f"/api/products/{p1['id']}", headers=auth_headers).json()[
        "quantity_on_hand"
    ] == 5

    cancel_completed = client.post(
        f"/api/orders/{o1['id']}/cancel", headers=auth_headers
    )
    assert cancel_completed.status_code == 409
    assert cancel_completed.json()["code"] == "invalid_order_transition"

    cancelled = client.post(f"/api/orders/{o2['id']}/cancel", headers=auth_headers)
    assert cancelled.status_code == 200
    x_body = cancelled.json()
    assert x_body["status"] == "cancelled"
    assert x_body["cancelled_at"] is not None
    assert x_body["completed_at"] is None

    assert client.get(f"/api/products/{p1['id']}", headers=auth_headers).json()[
        "quantity_on_hand"
    ] == 7
    assert client.get(f"/api/products/{p2['id']}", headers=auth_headers).json()[
        "quantity_on_hand"
    ] == 5

    repeat_cancel = client.post(f"/api/orders/{o2['id']}/cancel", headers=auth_headers)
    assert repeat_cancel.status_code == 409
    complete_cancelled = client.post(
        f"/api/orders/{o2['id']}/complete", headers=auth_headers
    )
    assert complete_cancelled.status_code == 409
    assert client.post("/api/orders/99999/cancel", headers=auth_headers).status_code == 404
    assert client.post("/api/orders/99999/complete", headers=auth_headers).status_code == 404
