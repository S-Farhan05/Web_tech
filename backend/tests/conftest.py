import os
from pathlib import Path

import pytest
from alembic.config import Config
from dotenv import load_dotenv
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.orm import Session, sessionmaker

from alembic import command
from app.core.config import normalize_postgres_url
from app.core.security import create_access_token, hash_password
from app.db.session import build_engine, get_db
from app.main import app
from app.models.user import User

BACKEND_DIR = Path(__file__).resolve().parents[1]
load_dotenv(BACKEND_DIR / ".env", override=False)


def get_test_database_url() -> str:
    url = normalize_postgres_url(os.environ.get("TEST_DATABASE_URL", ""))
    if not url:
        raise RuntimeError("TEST_DATABASE_URL must be set to run tests against PostgreSQL.")
    if not url.startswith("postgresql+psycopg://"):
        raise RuntimeError("Tests must run against a PostgreSQL database.")
    return url


@pytest.fixture(scope="session")
def test_engine():
    test_url = get_test_database_url()
    alembic_cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    alembic_cfg.set_main_option("sqlalchemy.url", test_url)
    command.upgrade(alembic_cfg, "head")

    engine = build_engine(test_url)
    yield engine
    engine.dispose()


@pytest.fixture()
def test_session_factory(test_engine) -> sessionmaker[Session]:
    factory = sessionmaker(bind=test_engine, autoflush=False, autocommit=False)
    with factory() as session:
        session.execute(
            text(
                "TRUNCATE TABLE order_items, orders, inventory, products, categories, users "
                "RESTART IDENTITY CASCADE"
            )
        )
        session.commit()
    return factory


@pytest.fixture()
def db_session(test_session_factory: sessionmaker[Session]) -> Session:
    with test_session_factory() as session:
        yield session
        session.rollback()


@pytest.fixture()
def client(test_session_factory: sessionmaker[Session]):
    def override_get_db():
        session = test_session_factory()
        try:
            yield session
        finally:
            session.close()

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()


@pytest.fixture()
def admin_user(db_session: Session) -> User:
    user = User(
        email="admin@stockflow.local",
        password_hash=hash_password("AdminPass123!"),
        full_name="Test Admin",
        role="administrator",
        is_active=True,
    )
    db_session.add(user)
    db_session.commit()
    db_session.refresh(user)
    return user


@pytest.fixture()
def auth_headers(admin_user: User) -> dict[str, str]:
    token = create_access_token(admin_user.id, admin_user.role)
    return {"Authorization": f"Bearer {token}"}
