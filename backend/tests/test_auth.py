from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.models.user import User


def _create_user(
    db: Session,
    email: str = "admin@stockflow.test",
    password: str = "Secret123!",
    is_active: bool = True,
) -> User:
    user = User(
        email=email,
        password_hash=hash_password(password),
        full_name="Test Admin",
        role="administrator",
        is_active=is_active,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


def test_login_success_and_me_endpoint(client: TestClient, db_session: Session) -> None:
    _create_user(db_session)

    login_res = client.post(
        "/api/auth/login",
        json={"email": "ADMIN@StockFlow.test", "password": "Secret123!"},
    )
    assert login_res.status_code == 200
    body = login_res.json()
    assert body["token_type"] == "bearer"
    assert body["user"]["email"] == "admin@stockflow.test"
    assert "password_hash" not in body["user"]

    me_res = client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {body['access_token']}"},
    )
    assert me_res.status_code == 200
    assert me_res.json()["email"] == "admin@stockflow.test"


def test_login_rejects_invalid_credentials_generically(
    client: TestClient, db_session: Session
) -> None:
    _create_user(db_session)

    bad_pass = client.post(
        "/api/auth/login",
        json={"email": "admin@stockflow.test", "password": "WrongPassword"},
    )
    bad_email = client.post(
        "/api/auth/login",
        json={"email": "unknown@stockflow.test", "password": "Secret123!"},
    )

    assert bad_pass.status_code == 401
    assert bad_email.status_code == 401
    assert bad_pass.json() == bad_email.json()
    assert bad_pass.json()["code"] == "unauthorized"


def test_me_requires_valid_active_user_token(
    client: TestClient, db_session: Session
) -> None:
    no_token = client.get("/api/auth/me")
    assert no_token.status_code == 401
    assert no_token.json()["code"] == "unauthorized"

    bad_token = client.get("/api/auth/me", headers={"Authorization": "Bearer not.a.jwt"})
    assert bad_token.status_code == 401

    user = _create_user(db_session, is_active=True)
    login_res = client.post(
        "/api/auth/login",
        json={"email": "admin@stockflow.test", "password": "Secret123!"},
    )
    token = login_res.json()["access_token"]

    user.is_active = False
    db_session.commit()

    deactivated_res = client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert deactivated_res.status_code == 401
