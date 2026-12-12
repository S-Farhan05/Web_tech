from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.core.errors import register_exception_handlers
from app.db.session import get_db
from app.main import app


def test_health_returns_ok(client: TestClient) -> None:
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "database": "ok"}


def test_not_found_uses_standard_error_shape(client: TestClient) -> None:
    response = client.get("/api/missing-endpoint")
    assert response.status_code == 404
    body = response.json()
    assert set(body.keys()) == {"code", "message", "details"}
    assert body["code"] == "not_found"


def test_unexpected_exception_returns_safe_500() -> None:
    test_app = FastAPI()
    register_exception_handlers(test_app)

    @test_app.get("/boom")
    def boom():
        raise RuntimeError("secret postgres connection string leak")

    with TestClient(test_app, raise_server_exceptions=False) as test_client:
        response = test_client.get("/boom")

    assert response.status_code == 500
    body = response.json()
    assert body == {
        "code": "internal_error",
        "message": "An unexpected error occurred.",
        "details": None,
    }


def test_health_handles_database_failure() -> None:
    class BrokenSession:
        def execute(self, *_args, **_kwargs):
            raise RuntimeError("pg password leaked")

    def broken_db():
        yield BrokenSession()

    app.dependency_overrides[get_db] = broken_db
    try:
        with TestClient(app) as test_client:
            response = test_client.get("/api/health")
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 503
    body = response.json()
    assert body == {
        "code": "database_unavailable",
        "message": "Database connection failed.",
        "details": None,
    }
