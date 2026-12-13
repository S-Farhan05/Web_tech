from fastapi.testclient import TestClient


def test_dashboard_requires_auth(client: TestClient) -> None:
    assert client.get("/api/dashboard/summary").status_code == 401


def test_dashboard_empty_database(
    client: TestClient, auth_headers: dict[str, str]
) -> None:
    res = client.get("/api/dashboard/summary", headers=auth_headers)
    assert res.status_code == 200
    assert res.json() == {
        "active_products_count": 0,
        "total_stock_units": 0,
        "pending_orders_count": 0,
        "completed_orders_count": 0,
        "low_stock_count": 0,
        "total_sales_amount": "0.00",
        "low_stock_products": [],
        "recent_orders": [],
    }


def test_dashboard_figures_match_database_state(
    client: TestClient, auth_headers: dict[str, str]
) -> None:
    cat = client.post(
        "/api/categories", json={"name": "Office"}, headers=auth_headers
    ).json()

    p_normal = client.post(
        "/api/products",
        json={
            "sku": "OFF-1",
            "name": "Desk Lamp",
            "category_id": cat["id"],
            "price": "30.00",
            "low_stock_threshold": 3,
            "initial_quantity": 10,
        },
        headers=auth_headers,
    ).json()
    p_low = client.post(
        "/api/products",
        json={
            "sku": "OFF-2",
            "name": "Notebook",
            "category_id": cat["id"],
            "price": "10.00",
            "low_stock_threshold": 5,
            "initial_quantity": 6,
        },
        headers=auth_headers,
    ).json()
    p_inactive = client.post(
        "/api/products",
        json={
            "sku": "OFF-3",
            "name": "Retired Pen",
            "category_id": cat["id"],
            "price": "2.00",
            "low_stock_threshold": 5,
            "initial_quantity": 1,
        },
        headers=auth_headers,
    ).json()
    client.delete(f"/api/products/{p_inactive['id']}", headers=auth_headers)

    o_completed = client.post(
        "/api/orders",
        json={
            "customer_name": "Cust 1",
            "items": [{"product_id": p_normal["id"], "quantity": 2}],
        },
        headers=auth_headers,
    ).json()
    client.post(f"/api/orders/{o_completed['id']}/complete", headers=auth_headers)

    o_cancelled = client.post(
        "/api/orders",
        json={
            "customer_name": "Cust 2",
            "items": [{"product_id": p_normal["id"], "quantity": 1}],
        },
        headers=auth_headers,
    ).json()
    client.post(f"/api/orders/{o_cancelled['id']}/cancel", headers=auth_headers)

    # Create 4 more pending orders (6 total orders so recent_orders returns latest 5).
    for idx in range(3, 7):
        res = client.post(
            "/api/orders",
            json={
                "customer_name": f"Cust {idx}",
                "items": [{"product_id": p_low["id"], "quantity": 1}],
            },
            headers=auth_headers,
        )
        assert res.status_code == 201

    # p_normal has 8 units left, p_low has 2 units left (<= threshold 5), p_inactive excluded.
    summary = client.get("/api/dashboard/summary", headers=auth_headers)
    assert summary.status_code == 200
    body = summary.json()

    assert body["active_products_count"] == 2
    assert body["total_stock_units"] == 10
    assert body["pending_orders_count"] == 4
    assert body["completed_orders_count"] == 1
    assert body["low_stock_count"] == 1
    assert body["total_sales_amount"] == "60.00"
    assert [p["sku"] for p in body["low_stock_products"]] == ["OFF-2"]
    assert len(body["recent_orders"]) == 5
    assert [o["customer_name"] for o in body["recent_orders"]] == [
        "Cust 6",
        "Cust 5",
        "Cust 4",
        "Cust 3",
        "Cust 2",
    ]
