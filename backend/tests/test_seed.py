import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.category import Category
from app.models.order import Order
from app.models.product import Product
from app.models.user import User
from app.seed import seed_admin, seed_sample_data


def test_seed_admin_is_idempotent_and_enables_login(
    client: TestClient, db_session: Session
) -> None:
    first = seed_admin(
        db_session,
        email="  Admin@StockFlow.local ",
        password="AdminPassword123!",
        full_name="Root Admin",
    )
    second = seed_admin(
        db_session,
        email="admin@stockflow.local",
        password="DifferentPassword123!",
        full_name="Root Admin",
    )

    assert first.id == second.id
    assert first.email == "admin@stockflow.local"
    assert first.role == "administrator"
    assert first.password_hash != "AdminPassword123!"

    count = db_session.scalar(select(func.count()).select_from(User))
    assert count == 1

    login_res = client.post(
        "/api/auth/login",
        json={"email": "admin@stockflow.local", "password": "AdminPassword123!"},
    )
    assert login_res.status_code == 200
    token = login_res.json()["access_token"]

    me_res = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me_res.status_code == 200
    assert me_res.json()["role"] == "administrator"


def test_seed_admin_requires_credentials(db_session: Session) -> None:
    with pytest.raises(ValueError):
        seed_admin(db_session, email="", password="secret")
    with pytest.raises(ValueError):
        seed_admin(db_session, email="admin@stockflow.local", password="")


def test_seed_sample_data_is_labelled_and_idempotent(db_session: Session) -> None:
    admin = seed_admin(
        db_session,
        email="admin@stockflow.local",
        password="AdminPassword123!",
    )
    assert db_session.scalar(select(func.count()).select_from(Product)) == 0

    seed_sample_data(db_session, admin)
    seed_sample_data(db_session, admin)

    categories = list(db_session.scalars(select(Category)))
    products = list(db_session.scalars(select(Product)))
    orders = list(db_session.scalars(select(Order)))

    assert len(categories) == 4
    assert all(c.name.startswith("[Sample]") for c in categories)
    assert len(products) == 12
    assert all(p.name.startswith("[Sample]") for p in products)
    assert len(orders) == 8
    assert all(o.customer_name.startswith("[Sample]") for o in orders)
    assert {o.status for o in orders} == {"completed", "pending", "cancelled"}

    demo_unit = db_session.scalar(
        select(Product).where(Product.sku == "SAMPLE_003")
    )
    assert demo_unit is not None
    assert demo_unit.inventory.quantity_on_hand == 1
