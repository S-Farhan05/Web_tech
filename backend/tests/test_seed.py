import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.user import User
from app.seed import seed_admin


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
