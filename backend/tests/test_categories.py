from fastapi.testclient import TestClient


def test_categories_require_authentication(client: TestClient) -> None:
    assert client.get("/api/categories").status_code == 401
    assert client.post("/api/categories", json={"name": "Electronics"}).status_code == 401


def test_create_and_list_categories(
    client: TestClient, auth_headers: dict[str, str]
) -> None:
    res_b = client.post(
        "/api/categories", json={"name": "  Office Supplies "}, headers=auth_headers
    )
    res_a = client.post(
        "/api/categories", json={"name": "Electronics"}, headers=auth_headers
    )

    assert res_b.status_code == 201
    assert res_b.json()["name"] == "Office Supplies"
    assert res_a.status_code == 201

    list_res = client.get("/api/categories", headers=auth_headers)
    assert list_res.status_code == 200
    names = [item["name"] for item in list_res.json()]
    assert names == ["Electronics", "Office Supplies"]


def test_duplicate_and_blank_category_rejected(
    client: TestClient, auth_headers: dict[str, str]
) -> None:
    blank = client.post("/api/categories", json={"name": "   "}, headers=auth_headers)
    assert blank.status_code == 422

    first = client.post("/api/categories", json={"name": "Hardware"}, headers=auth_headers)
    assert first.status_code == 201

    duplicate = client.post(
        "/api/categories", json={"name": "  hardware "}, headers=auth_headers
    )
    assert duplicate.status_code == 409
    assert duplicate.json()["code"] == "duplicate_category"
