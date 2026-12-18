import uuid

REGISTER_URL = "/api/v1/auth/register"
LOGIN_URL = "/api/v1/auth/login"
ME_URL = "/api/v1/users/me"


def _payload(**overrides):
    base = {
        "full_name": "Test Citizen",
        "email": f"{uuid.uuid4().hex[:8]}@example.com",
        "username": f"user_{uuid.uuid4().hex[:8]}",
        "password": "Password1",
        "confirm_password": "Password1",
    }
    base.update(overrides)
    return base


def _register(client, **overrides):
    return client.post(REGISTER_URL, json=_payload(**overrides))


def _login(client, identifier, password="Password1"):
    return client.post(LOGIN_URL, json={"identifier": identifier, "password": password})


def test_register_creates_citizen(client):
    payload = _payload()
    resp = _register(client, **payload)
    assert resp.status_code == 201
    body = resp.json()
    assert body["email"] == payload["email"].lower()
    assert body["role"] == "CITIZEN"
    assert "password" not in body and "password_hash" not in body


def test_register_duplicate_email_rejected(client):
    payload = _payload(email="dup@example.com")
    assert _register(client, **payload).status_code == 201
    resp = _register(client, **{**payload, "username": "other_user_1"})
    assert resp.status_code == 400
    assert "email" in resp.json()["detail"].lower()


def test_register_duplicate_username_rejected(client):
    payload = _payload(username="same_name")
    assert _register(client, **payload).status_code == 201
    resp = _register(client, **{**payload, "email": "other@example.com"})
    assert resp.status_code == 400
    assert "username" in resp.json()["detail"].lower()


def test_register_password_mismatch_rejected(client):
    resp = _register(client, confirm_password="Different1")
    assert resp.status_code == 422


def test_register_weak_password_rejected(client):
    resp = _register(client, password="alllowercase", confirm_password="alllowercase")
    assert resp.status_code == 422


def test_register_bad_username_rejected(client):
    resp = _register(client, username="bad name!")
    assert resp.status_code == 422


def test_register_never_allows_privileged_role(client):
    payload = _payload(role="ADMIN")
    resp = _register(client, **payload)
    assert resp.status_code == 201
    assert resp.json()["role"] == "CITIZEN"


def test_login_with_email_and_username(client):
    payload = _payload()
    _register(client, **payload)
    for ident in (payload["email"], payload["username"]):
        resp = _login(client, ident)
        assert resp.status_code == 200, ident
        body = resp.json()
        assert body["access_token"] and body["refresh_token"]
        assert body["token_type"] == "bearer"


def test_login_invalid_credentials(client):
    payload = _payload()
    _register(client, **payload)
    assert _login(client, payload["email"], "WrongPass1").status_code == 401
    assert _login(client, "nobody@example.com", "Password1").status_code == 401


def test_login_rate_limited(client):
    _register(client)
    for _ in range(5):
        assert _login(client, "ghost@example.com", "nope").status_code == 401
    assert _login(client, "ghost@example.com", "nope").status_code == 429


def test_me_requires_auth(client):
    assert client.get(ME_URL).status_code == 401


def test_me_returns_current_user(client):
    payload = _payload()
    _register(client, **payload)
    tokens = _login(client, payload["email"]).json()
    resp = client.get(ME_URL, headers={"Authorization": f"Bearer {tokens['access_token']}"})
    assert resp.status_code == 200
    assert resp.json()["username"] == payload["username"]


def test_me_rejects_garbage_token(client):
    resp = client.get(ME_URL, headers={"Authorization": "Bearer not.a.token"})
    assert resp.status_code == 401


def test_refresh_rotates_tokens(client):
    payload = _payload()
    _register(client, **payload)
    tokens = _login(client, payload["email"]).json()
    resp = client.post("/api/v1/auth/refresh", json={"refresh_token": tokens["refresh_token"]})
    assert resp.status_code == 200
    new = resp.json()
    assert new["access_token"] != tokens["access_token"]


def test_refresh_rejects_revoked_token(client):
    payload = _payload()
    _register(client, **payload)
    tokens = _login(client, payload["email"]).json()
    client.post(
        "/api/v1/auth/logout",
        json={"refresh_token": tokens["refresh_token"]},
        headers={"Authorization": f"Bearer {tokens['access_token']}"},
    )
    resp = client.post("/api/v1/auth/refresh", json={"refresh_token": tokens["refresh_token"]})
    assert resp.status_code == 401
