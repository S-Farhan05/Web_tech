from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.main import app
from app.models.inventory import Inventory
from app.models.product import Product


def _create_category(client: TestClient, auth_headers: dict[str, str], name: str) -> int:
    res = client.post("/api/categories", json={"name": name}, headers=auth_headers)
    assert res.status_code == 201
    return res.json()["id"]


def test_create_product_requires_auth(client: TestClient) -> None:
    res = client.post(
        "/api/products",
        json={
            "sku": "SKU-1",
            "name": "Mouse",
            "category_id": 1,
            "price": "19.99",
            "low_stock_threshold": 5,
            "initial_quantity": 10,
        },
    )
    assert res.status_code == 401


def test_create_product_creates_inventory_atomically(
    client: TestClient, auth_headers: dict[str, str], db_session: Session
) -> None:
    cat_id = _create_category(client, auth_headers, "Peripherals")

    res = client.post(
        "/api/products",
        json={
            "sku": "  KB-100 ",
            "name": "Mechanical Keyboard",
            "description": "Compact keyboard",
            "category_id": cat_id,
            "price": "79.50",
            "low_stock_threshold": 5,
            "initial_quantity": 4,
        },
        headers=auth_headers,
    )
    assert res.status_code == 201
    body = res.json()
    assert body["sku"] == "KB-100"
    assert body["category_name"] == "Peripherals"
    assert body["price"] == "79.50"
    assert body["quantity_on_hand"] == 4
    assert body["is_low_stock"] is True
    assert body["is_active"] is True

    assert db_session.scalar(select(func.count()).select_from(Product)) == 1
    assert db_session.scalar(select(func.count()).select_from(Inventory)) == 1


def test_duplicate_sku_rolls_back_atomically(
    client: TestClient, auth_headers: dict[str, str], db_session: Session
) -> None:
    cat_id = _create_category(client, auth_headers, "Hardware")

    first = client.post(
        "/api/products",
        json={
            "sku": "SKU-DUP",
            "name": "USB Hub",
            "category_id": cat_id,
            "price": "25.00",
            "low_stock_threshold": 2,
            "initial_quantity": 12,
        },
        headers=auth_headers,
    )
    assert first.status_code == 201

    dup = client.post(
        "/api/products",
        json={
            "sku": "sku-dup",
            "name": "Another Hub",
            "category_id": cat_id,
            "price": "30.00",
            "low_stock_threshold": 2,
            "initial_quantity": 5,
        },
        headers=auth_headers,
    )
    assert dup.status_code == 409
    assert dup.json()["code"] == "duplicate_sku"

    assert db_session.scalar(select(func.count()).select_from(Product)) == 1
    assert db_session.scalar(select(func.count()).select_from(Inventory)) == 1


def test_create_product_validation_and_missing_category(
    client: TestClient, auth_headers: dict[str, str]
) -> None:
    cat_id = _create_category(client, auth_headers, "Cables")

    bad_price = client.post(
        "/api/products",
        json={
            "sku": "CAB-1",
            "name": "HDMI",
            "category_id": cat_id,
            "price": "10.123",
            "low_stock_threshold": 1,
            "initial_quantity": 1,
        },
        headers=auth_headers,
    )
    assert bad_price.status_code == 422

    missing_cat = client.post(
        "/api/products",
        json={
            "sku": "CAB-2",
            "name": "HDMI",
            "category_id": 99999,
            "price": "10.00",
            "low_stock_threshold": 1,
            "initial_quantity": 1,
        },
        headers=auth_headers,
    )
    assert missing_cat.status_code == 404


def test_create_product_mid_transaction_failure_leaves_no_product_row(
    client: TestClient,
    auth_headers: dict[str, str],
    db_session: Session,
    monkeypatch,
) -> None:
    cat_id = _create_category(client, auth_headers, "Storage")

    def boom(*_args, **_kwargs):
        raise RuntimeError("Simulated failure before inventory creation")

    monkeypatch.setattr("app.services.product_service.Inventory", boom)

    with TestClient(app, raise_server_exceptions=False) as safe_client:
        res = safe_client.post(
            "/api/products",
            json={
                "sku": "SSD-1",
                "name": "NVMe SSD",
                "category_id": cat_id,
                "price": "99.00",
                "low_stock_threshold": 3,
                "initial_quantity": 10,
            },
            headers=auth_headers,
        )
    assert res.status_code == 500
    assert db_session.scalar(select(func.count()).select_from(Product)) == 0
    assert db_session.scalar(select(func.count()).select_from(Inventory)) == 0


def test_list_search_filter_pagination_and_detail(
    client: TestClient, auth_headers: dict[str, str], db_session: Session
) -> None:
    cat_hw = _create_category(client, auth_headers, "Hardware")
    cat_sw = _create_category(client, auth_headers, "Software")

    samples = [
        ("HW-01", "Alpha Mouse", cat_hw, "20.00", 5, 3),
        ("HW-02", "Beta Keyboard", cat_hw, "50.00", 5, 10),
        ("SW-01", "Gamma License", cat_sw, "100.00", 2, 2),
    ]
    created_ids = []
    for sku, name, cid, price, threshold, qty in samples:
        res = client.post(
            "/api/products",
            json={
                "sku": sku,
                "name": name,
                "category_id": cid,
                "price": price,
                "low_stock_threshold": threshold,
                "initial_quantity": qty,
            },
            headers=auth_headers,
        )
        assert res.status_code == 201
        created_ids.append(res.json()["id"])

    inactive_product = db_session.get(Product, created_ids[2])
    assert inactive_product is not None
    inactive_product.is_active = False
    db_session.commit()

    default_list = client.get("/api/products", headers=auth_headers)
    assert default_list.status_code == 200
    assert default_list.json()["total"] == 2
    assert [i["sku"] for i in default_list.json()["items"]] == ["HW-01", "HW-02"]

    with_inactive = client.get(
        "/api/products?include_inactive=true", headers=auth_headers
    )
    assert with_inactive.json()["total"] == 3

    search_sku = client.get("/api/products?search=hw-02", headers=auth_headers)
    assert search_sku.json()["total"] == 1
    assert search_sku.json()["items"][0]["name"] == "Beta Keyboard"

    low_stock = client.get("/api/products?low_stock_only=true", headers=auth_headers)
    assert low_stock.json()["total"] == 1
    assert low_stock.json()["items"][0]["sku"] == "HW-01"

    cat_filtered = client.get(
        f"/api/products?category_id={cat_sw}&include_inactive=true", headers=auth_headers
    )
    assert cat_filtered.json()["total"] == 1
    assert cat_filtered.json()["items"][0]["sku"] == "SW-01"

    paged = client.get(
        "/api/products?include_inactive=true&page=2&page_size=2", headers=auth_headers
    )
    assert paged.json()["total"] == 3
    assert paged.json()["page"] == 2
    assert paged.json()["page_size"] == 2
    assert len(paged.json()["items"]) == 1

    detail = client.get(f"/api/products/{created_ids[0]}", headers=auth_headers)
    assert detail.status_code == 200
    assert detail.json()["quantity_on_hand"] == 3

    missing = client.get("/api/products/99999", headers=auth_headers)
    assert missing.status_code == 404


def test_update_and_deactivate_product(
    client: TestClient, auth_headers: dict[str, str], db_session: Session
) -> None:
    cat_a = _create_category(client, auth_headers, "Audio")
    cat_b = _create_category(client, auth_headers, "Video")

    p1 = client.post(
        "/api/products",
        json={
            "sku": "AUD-1",
            "name": "Headphones",
            "category_id": cat_a,
            "price": "50.00",
            "low_stock_threshold": 3,
            "initial_quantity": 15,
        },
        headers=auth_headers,
    ).json()
    p2 = client.post(
        "/api/products",
        json={
            "sku": "VID-1",
            "name": "Webcam",
            "category_id": cat_b,
            "price": "80.00",
            "low_stock_threshold": 2,
            "initial_quantity": 6,
        },
        headers=auth_headers,
    ).json()

    updated = client.put(
        f"/api/products/{p1['id']}",
        json={
            "sku": "AUD-1X",
            "name": "Studio Headphones",
            "description": "Updated model",
            "category_id": cat_b,
            "price": "65.00",
            "low_stock_threshold": 4,
        },
        headers=auth_headers,
    )
    assert updated.status_code == 200
    u_body = updated.json()
    assert u_body["sku"] == "AUD-1X"
    assert u_body["category_name"] == "Video"
    assert u_body["price"] == "65.00"
    assert u_body["quantity_on_hand"] == 15

    dup_sku = client.put(
        f"/api/products/{p1['id']}",
        json={
            "sku": "vid-1",
            "name": "Studio Headphones",
            "category_id": cat_b,
            "price": "65.00",
            "low_stock_threshold": 4,
        },
        headers=auth_headers,
    )
    assert dup_sku.status_code == 409

    deactivated = client.delete(f"/api/products/{p1['id']}", headers=auth_headers)
    assert deactivated.status_code == 200
    assert deactivated.json()["is_active"] is False
    assert deactivated.json()["quantity_on_hand"] == 15

    active_list = client.get("/api/products", headers=auth_headers).json()
    assert [i["id"] for i in active_list["items"]] == [p2["id"]]
    assert db_session.scalar(select(func.count()).select_from(Product)) == 2

    reactivated = client.put(
        f"/api/products/{p1['id']}",
        json={
            "sku": "AUD-1X",
            "name": "Studio Headphones",
            "category_id": cat_b,
            "price": "65.00",
            "low_stock_threshold": 4,
            "is_active": True,
        },
        headers=auth_headers,
    )
    assert reactivated.status_code == 200
    assert reactivated.json()["is_active"] is True


def test_stock_adjustment_positive_negative_and_below_zero_rejection(
    client: TestClient, auth_headers: dict[str, str]
) -> None:
    cat_id = _create_category(client, auth_headers, "Accessories")
    created = client.post(
        "/api/products",
        json={
            "sku": "ACC-1",
            "name": "Mousepad",
            "category_id": cat_id,
            "price": "15.00",
            "low_stock_threshold": 5,
            "initial_quantity": 4,
        },
        headers=auth_headers,
    ).json()
    pid = created["id"]

    inc = client.post(
        f"/api/products/{pid}/stock_adjustment",
        json={"adjustment": 5},
        headers=auth_headers,
    )
    assert inc.status_code == 200
    assert inc.json()["quantity_on_hand"] == 9
    assert inc.json()["is_low_stock"] is False

    dec = client.post(
        f"/api/products/{pid}/stock_adjustment",
        json={"adjustment": -4},
        headers=auth_headers,
    )
    assert dec.status_code == 200
    assert dec.json()["quantity_on_hand"] == 5
    assert dec.json()["is_low_stock"] is True

    too_low = client.post(
        f"/api/products/{pid}/stock_adjustment",
        json={"adjustment": -6},
        headers=auth_headers,
    )
    assert too_low.status_code == 409
    assert too_low.json()["code"] == "insufficient_stock"

    detail = client.get(f"/api/products/{pid}", headers=auth_headers)
    assert detail.json()["quantity_on_hand"] == 5

    non_int = client.post(
        f"/api/products/{pid}/stock_adjustment",
        json={"adjustment": 1.5},
        headers=auth_headers,
    )
    assert non_int.status_code == 422

    missing = client.post(
        "/api/products/99999/stock_adjustment",
        json={"adjustment": 1},
        headers=auth_headers,
    )
    assert missing.status_code == 404
