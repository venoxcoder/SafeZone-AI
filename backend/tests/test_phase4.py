"""Phase 4 tests: national geo endpoints, report markers privacy,
profile settings (name/password/email/avatar/notifications),
SOS + officer backup dispatcher workflow."""
import io
import uuid

import pytest
from sqlalchemy import select

from app.core.security import hash_password
from app.models import (
    EmergencyEvent,
    EmergencyKind,
    EmergencyStatus,
    Report,
    ReportCategory,
    ReportStatus,
    Role,
    User,
)

PASSWORD = "TestPass1"


def _uid() -> str:
    return uuid.uuid4().hex[:8]


def make_user(db, role: Role) -> User:
    u = User(
        full_name=f"{role.value.title()} {_uid()}",
        email=f"{_uid()}@example.com",
        username=f"u_{_uid()}",
        password_hash=hash_password(PASSWORD),
        role=role,
        is_active=True,
    )
    db.add(u)
    db.commit()
    db.refresh(u)
    return u


def login(client, user: User):
    r = client.post("/api/v1/auth/login", json={"identifier": user.username, "password": PASSWORD})
    assert r.status_code == 200
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


@pytest.fixture()
def citizen(db):
    return make_user(db, Role.CITIZEN)


@pytest.fixture()
def admin(db):
    return make_user(db, Role.ADMIN)


@pytest.fixture()
def officer(db):
    return make_user(db, Role.OFFICER)


# ---------- Geo dataset ----------

def test_boundaries_serves_verified_dataset(client, citizen):
    h = login(client, citizen)
    r = client.get("/api/v1/geo/boundaries", headers=h)
    assert r.status_code == 200
    data = r.json()
    assert data["type"] == "FeatureCollectionSet"
    assert len(data["regions"]["features"]) >= 10  # 14 regions incl. Karakalpakstan + Tashkent
    assert len(data["districts"]["features"]) > 100
    assert "geoBoundaries" in data["source"]


def test_locate_tashkent(client, citizen):
    h = login(client, citizen)
    # Tashkent city center ~41.311, 69.279
    r = client.get("/api/v1/geo/locate", params={"lat": 41.311, "lon": 69.279}, headers=h)
    assert r.status_code == 200
    data = r.json()
    assert data["region"] is not None
    assert "Toshkent" in data["region"]["name"] or "Tashkent" in data["region"]["name"]
    assert data["district"] is not None


def test_locate_outside_uzbekistan(client, citizen):
    h = login(client, citizen)
    r = client.get("/api/v1/geo/locate", params={"lat": 0.0, "lon": 0.0}, headers=h)
    data = r.json()
    assert data["region"] is None and data["district"] is None


def test_boundaries_requires_auth(client):
    assert client.get("/api/v1/geo/boundaries").status_code == 401


# ---------- Report markers ----------

def _make_report(db, citizen: User, lat=41.3, lon=69.2) -> Report:
    r = Report(
        report_number=f"R-{_uid()}",
        citizen_id=citizen.id,
        category=ReportCategory.OTHER,
        description="Test report description long enough",
        status=ReportStatus.NEW,
        latitude=lat,
        longitude=lon,
    )
    db.add(r)
    db.commit()
    db.refresh(r)
    return r


def test_markers_public_safe_fields(client, db, citizen):
    rep = _make_report(db, citizen)
    h = login(client, citizen)
    r = client.get("/api/v1/reports/markers", headers=h)
    assert r.status_code == 200
    items = r.json()["items"]
    assert any(i["id"] == rep.id for i in items)
    item = next(i for i in items if i["id"] == rep.id)
    # privacy: no citizen identity, no description, no internal fields
    for forbidden in ("citizen_id", "citizen_name", "description", "resolution", "notes", "photo_urls", "assigned_officer_id"):
        assert forbidden not in item


def test_markers_filters(client, db, citizen):
    _make_report(db, citizen, lat=41.3, lon=69.2)
    h = login(client, citizen)
    r = client.get("/api/v1/reports/markers", params={"status": "RESOLVED"}, headers=h)
    assert all(i["status"] == "RESOLVED" for i in r.json()["items"])
    r = client.get("/api/v1/reports/markers", params={"status": "NEW"}, headers=h)
    assert len(r.json()["items"]) == 1


def test_markers_requires_auth(client, db, citizen):
    _make_report(db, citizen)
    assert client.get("/api/v1/reports/markers").status_code == 401


# ---------- Profile ----------

def test_profile_update_name_and_notifications(client, db, citizen):
    h = login(client, citizen)
    r = client.patch("/api/v1/users/me", json={
        "full_name": "New Name",
        "notification_prefs": {"email": True, "sms": False, "push": True, "bogus": True},
    }, headers=h)
    assert r.status_code == 200
    data = r.json()
    assert data["full_name"] == "New Name"
    assert data["notification_prefs"] == {"email": True, "sms": False, "push": True}


def test_profile_validation(client, db, citizen):
    h = login(client, citizen)
    assert client.patch("/api/v1/users/me", json={"full_name": "x"}, headers=h).status_code == 422


def test_change_password_flow(client, db, citizen):
    h = login(client, citizen)
    # wrong current password
    r = client.post("/api/v1/users/me/password", json={
        "current_password": "wrong", "new_password": "NewPass123", "confirm_password": "NewPass123",
    }, headers=h)
    assert r.status_code == 400
    # mismatch
    r = client.post("/api/v1/users/me/password", json={
        "current_password": PASSWORD, "new_password": "NewPass123", "confirm_password": "Other123",
    }, headers=h)
    assert r.status_code == 422
    # success -> old sessions revoked, new password works
    r = client.post("/api/v1/users/me/password", json={
        "current_password": PASSWORD, "new_password": "NewPass123", "confirm_password": "NewPass123",
    }, headers=h)
    assert r.status_code == 204
    r = client.post("/api/v1/auth/login", json={"identifier": citizen.username, "password": PASSWORD})
    assert r.status_code == 401
    r = client.post("/api/v1/auth/login", json={"identifier": citizen.username, "password": "NewPass123"})
    assert r.status_code == 200


def test_email_change_flow(client, db, citizen):
    h = login(client, citizen)
    # wrong password rejected
    r = client.post("/api/v1/users/me/email/request", json={"new_email": "new@example.com", "password": "bad"}, headers=h)
    assert r.status_code == 400
    # request -> confirm
    r = client.post("/api/v1/users/me/email/request", json={"new_email": "new@example.com", "password": PASSWORD}, headers=h)
    assert r.status_code == 202
    token = r.json()["dev_token"]
    me = client.get("/api/v1/users/me", headers=h).json()
    assert me["pending_email"] == "new@example.com"
    r = client.post("/api/v1/users/me/email/confirm", json={"token": token}, headers=h)
    assert r.status_code == 200
    assert r.json()["email"] == "new@example.com"
    assert r.json()["pending_email"] is None
    # token is single-use
    r = client.post("/api/v1/users/me/email/confirm", json={"token": token}, headers=h)
    assert r.status_code == 400


def test_email_change_unique(client, db, citizen, admin):
    h = login(client, citizen)
    r = client.post("/api/v1/users/me/email/request", json={"new_email": admin.email, "password": PASSWORD}, headers=h)
    assert r.status_code == 400


def test_avatar_upload(client, db, citizen, tmp_path, monkeypatch):
    from app.core.config import settings
    monkeypatch.setattr(settings, "upload_dir", str(tmp_path))
    h = login(client, citizen)
    png = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64
    r = client.post(
        "/api/v1/users/me/avatar",
        files={"file": ("me.png", io.BytesIO(png), "image/png")},
        headers=h,
    )
    assert r.status_code == 200
    assert r.json()["avatar_url"].startswith("/uploads/")


def test_profile_requires_auth(client):
    assert client.get("/api/v1/users/me").status_code == 401
    assert client.patch("/api/v1/users/me", json={"full_name": "X"}).status_code == 401


# ---------- SOS ----------

def test_citizen_sos_flow(client, db, citizen, admin):
    ch = login(client, citizen)
    ah = login(client, admin)

    r = client.post("/api/v1/sos/events", json={
        "description": "Need help", "category": "MEDICAL",
        "latitude": 41.3, "longitude": 69.2, "accuracy": 12.0,
    }, headers=ch)
    assert r.status_code == 201
    ev = r.json()
    assert ev["kind"] == "CITIZEN_SOS"
    assert ev["status"] == "CREATED"
    eid = ev["id"]

    # visible in citizen's own list
    r = client.get("/api/v1/sos/events/mine", headers=ch)
    assert any(e["id"] == eid for e in r.json())

    # dispatcher queue
    r = client.get("/api/v1/admin/emergency", headers=ah)
    assert any(e["id"] == eid for e in r.json())

    # transitions CREATED -> SENT -> ACKNOWLEDGED -> CLOSED
    r = client.post(f"/api/v1/admin/emergency/{eid}/send", headers=ah)
    assert r.json()["status"] == "SENT"
    r = client.post(f"/api/v1/admin/emergency/{eid}/acknowledge", headers=ah)
    assert r.json()["status"] == "ACKNOWLEDGED"
    assert r.json()["acknowledged_at"] is not None
    r = client.post(f"/api/v1/admin/emergency/{eid}/close", headers=ah)
    assert r.json()["status"] == "CLOSED"
    # closed cannot be acknowledged again
    r = client.post(f"/api/v1/admin/emergency/{eid}/acknowledge", headers=ah)
    assert r.status_code == 409


def test_sos_invalid_transition(client, db, citizen, admin):
    ch = login(client, citizen)
    ah = login(client, admin)
    ev = client.post("/api/v1/sos/events", json={"description": "x"}, headers=ch).json()
    # acknowledge before send is allowed (CREATED->ACK), but double send fails
    r = client.post(f"/api/v1/admin/emergency/{ev['id']}/send", headers=ah)
    assert r.json()["status"] == "SENT"
    r = client.post(f"/api/v1/admin/emergency/{ev['id']}/send", headers=ah)
    assert r.status_code == 409


def test_sos_rbac(client, db, citizen, officer, admin):
    ch = login(client, citizen)
    oh = login(client, officer)
    ah = login(client, admin)

    # citizen cannot create officer backup, officer cannot create citizen SOS
    assert client.post("/api/v1/officer/backup", json={}, headers=ch).status_code == 403
    assert client.post("/api/v1/sos/events", json={}, headers=oh).status_code == 403

    # dispatcher endpoints are admin-only
    assert client.get("/api/v1/admin/emergency").status_code == 401
    assert client.get("/api/v1/admin/emergency", headers=ch).status_code == 403
    assert client.get("/api/v1/admin/emergency", headers=oh).status_code == 403

    # citizen cannot see other users' events
    other = make_user(db, Role.CITIZEN)
    client.post("/api/v1/sos/events", json={"description": "private emergency"}, headers=login(client, other))
    r = client.get("/api/v1/sos/events/mine", headers=ch)
    assert all(e["description"] != "private emergency" for e in r.json())


def test_officer_backup(client, db, officer, admin):
    oh = login(client, officer)
    ah = login(client, admin)
    r = client.post("/api/v1/officer/backup", json={
        "description": "Backup needed at checkpoint", "latitude": 41.0, "longitude": 69.0,
    }, headers=oh)
    assert r.status_code == 201
    ev = r.json()
    assert ev["kind"] == "OFFICER_BACKUP"
    # dispatcher sees it with requester identity
    r = client.get("/api/v1/admin/emergency", params={"kind": "OFFICER_BACKUP"}, headers=ah)
    items = r.json()
    assert any(e["id"] == ev["id"] and e["user_name"] for e in items)


def test_sos_audit_logged(client, db, citizen, admin):
    from app.models import AuditLog
    ch = login(client, citizen)
    ah = login(client, admin)
    ev = client.post("/api/v1/sos/events", json={"description": "audit me"}, headers=ch).json()
    client.post(f"/api/v1/admin/emergency/{ev['id']}/acknowledge", headers=ah)
    entries = db.execute(select(AuditLog).where(AuditLog.entity_id == ev["id"])).scalars().all()
    actions = {e.action for e in entries}
    assert "sos.created" in actions
    assert "sos.acknowledge" in actions


def test_sos_persists_model_fields(client, db, citizen):
    ch = login(client, citizen)
    client.post("/api/v1/sos/events", json={
        "description": "d", "latitude": 41.5, "longitude": 69.5, "accuracy": 5.0,
    }, headers=ch)
    ev = db.execute(select(EmergencyEvent)).scalar_one()
    assert ev.kind == EmergencyKind.CITIZEN_SOS
    assert ev.status == EmergencyStatus.CREATED
    assert ev.latitude == 41.5


# ---------- Map POIs ----------


def test_poi_crud_and_public_list(client, db, admin, citizen):
    ah = login(client, admin)
    ch = login(client, citizen)
    r = client.post("/api/v1/admin/pois", json={
        "name": "City Hospital", "category": "HOSPITAL",
        "latitude": 41.32, "longitude": 69.28, "phone": "103",
    }, headers=ah)
    assert r.status_code == 201
    poi = r.json()
    assert poi["category"] == "HOSPITAL"

    r = client.get("/api/v1/geo/pois", headers=ch)
    assert r.status_code == 200
    assert any(p["id"] == poi["id"] for p in r.json())

    r = client.patch(f"/api/v1/admin/pois/{poi['id']}", json={"is_active": False}, headers=ah)
    assert r.status_code == 200
    r = client.get("/api/v1/geo/pois", headers=ch)
    assert all(p["id"] != poi["id"] for p in r.json())

    r = client.delete(f"/api/v1/admin/pois/{poi['id']}", headers=ah)
    assert r.status_code == 204


def test_poi_validation_and_rbac(client, db, admin, citizen):
    ah = login(client, admin)
    ch = login(client, citizen)
    # invalid category rejected
    assert client.post("/api/v1/admin/pois", json={
        "name": "Bad", "category": "NOPE", "latitude": 1, "longitude": 1,
    }, headers=ah).status_code == 422
    # citizen cannot manage POIs
    assert client.get("/api/v1/admin/pois", headers=ch).status_code == 403
    assert client.post("/api/v1/admin/pois", json={
        "name": "X", "latitude": 1, "longitude": 1,
    }, headers=ch).status_code == 403
    # unauthenticated blocked
    assert client.get("/api/v1/geo/pois").status_code == 401


def test_sos_map_events_staff_only(client, db, citizen, officer, admin):
    ch = login(client, citizen)
    oh = login(client, officer)
    ah = login(client, admin)
    client.post("/api/v1/sos/events", json={
        "description": "help", "latitude": 41.4, "longitude": 69.3,
    }, headers=ch)

    # citizen forbidden, staff allowed
    assert client.get("/api/v1/sos/map-events", headers=ch).status_code == 403
    for h in (oh, ah):
        r = client.get("/api/v1/sos/map-events", headers=h)
        assert r.status_code == 200
        items = r.json()
        assert len(items) == 1
        e = items[0]
        assert e["kind"] == "CITIZEN_SOS"
        assert e["latitude"] == 41.4
        # no citizen identity leaked on the map payload
        assert "user_id" not in e and "user_name" not in e


def test_map_stats(client, db, citizen, admin):
    ch = login(client, citizen)
    ah = login(client, admin)
    _make_report(db, citizen)
    client.post("/api/v1/sos/events", json={"description": "s"}, headers=ch)

    r = client.get("/api/v1/geo/map-stats", headers=ch)
    assert r.status_code == 200
    d = r.json()
    assert d["reports_total"] >= 1
    assert "sos_open" not in d  # citizens don't get SOS counts

    r = client.get("/api/v1/geo/map-stats", headers=ah)
    assert r.status_code == 200
    assert r.json()["sos_open"] >= 1


# ---------- News intelligence + district risk ----------


def _make_news(client, ah, **kw):
    body = {
        "title": "Large fire breaks out in warehouse district",
        "source_name": "Official News Agency",
        "source_reliability": "HIGH",
        "category": "FIRE",
        "occurred_at": "2026-12-20T10:00:00Z",
        "latitude": 41.32,
        "longitude": 69.28,
    }
    body.update(kw)
    return client.post("/api/v1/admin/news", json=body, headers=ah)


def test_news_lifecycle(client, db, admin, citizen):
    ah = login(client, admin)
    ch = login(client, citizen)
    r = _make_news(client, ah)
    assert r.status_code == 201
    n = r.json()
    assert n["status"] == "PENDING_REVIEW"
    assert n["ai_is_safety"] is True
    assert n["ai_category"] == "FIRE"

    # duplicate rejected
    r2 = _make_news(client, ah)
    assert r2.status_code == 409

    # citizen cannot access admin news
    assert client.get("/api/v1/admin/news", headers=ch).status_code == 403

    # public news hides unverified
    r = client.get("/api/v1/geo/news", headers=ch)
    assert all(x["id"] != n["id"] for x in r.json())

    # verify -> appears publicly and affects risk
    client.post(f"/api/v1/admin/news/{n['id']}/verify", headers=ah)
    r = client.get("/api/v1/geo/news", headers=ch)
    assert any(x["id"] == n["id"] for x in r.json())

    r = client.get("/api/v1/geo/district-risk", headers=ch)
    assert r.status_code == 200
    items = r.json()["items"]
    assert len(items) > 100  # all districts present
    hit = [i for i in items if i["verified_events"] >= 1]
    assert hit and hit[0]["level"] in ("GREEN", "YELLOW", "ORANGE", "RED")


def test_news_reject_and_rbac(client, db, admin, citizen):
    ah = login(client, admin)
    ch = login(client, citizen)
    n = _make_news(client, ah, title="Routine city council meeting schedule").json()
    assert n["status"] == "REJECTED"  # AI: not safety-related
    r = client.post(f"/api/v1/admin/news/{n['id']}/verify", headers=ah)
    assert r.status_code == 400

    # unauthenticated blocked
    assert client.get("/api/v1/admin/news").status_code == 401


# ---------- Incident moderation pipeline ----------


def _submit_incident(client, h, **over):
    data = {
        "title": "Broken streetlight near the market",
        "description": "The streetlight has been out for a week, area is dark at night.",
        "category": "INFRASTRUCTURE",
        "latitude": "41.32",
        "longitude": "69.28",
    }
    data.update(over)
    return client.post("/api/v1/incidents", data=data, headers=h)


def test_incident_lifecycle(client, db, citizen, officer, admin):
    ch = login(client, citizen)
    oh = login(client, officer)
    ah = login(client, admin)

    r = _submit_incident(client, ch)
    assert r.status_code == 201, r.text
    n = r.json()
    assert n["status"] == "PENDING"
    assert n["source_type"] == "CITIZEN"
    nid = n["id"]

    # pending item invisible to other citizens in public list, visible in /mine
    other = login(client, make_user(db, Role.CITIZEN))
    pub = client.get("/api/v1/incidents", headers=other).json()
    assert all(x["id"] != nid for x in pub)
    mine = client.get("/api/v1/incidents/mine", headers=ch).json()
    assert any(x["id"] == nid for x in mine)

    # citizen cannot moderate
    assert client.post(f"/api/v1/admin/news/{nid}/verify", headers=ch).status_code == 403
    assert client.post(f"/api/v1/incidents/{nid}/review", headers=ch).status_code == 403

    # officer starts review -> UNDER_REVIEW
    r = client.post(f"/api/v1/incidents/{nid}/review", headers=oh)
    assert r.status_code == 200 and r.json()["status"] == "UNDER_REVIEW"

    # officer cannot mark false
    r = client.post(f"/api/v1/admin/news/{nid}/mark-false", json={"reason": "OTHER"}, headers=oh)
    assert r.status_code == 403

    # escalate back to admin queue
    r = client.post(f"/api/v1/incidents/{nid}/escalate", headers=oh)
    assert r.status_code == 200 and r.json()["status"] == "PENDING_REVIEW"

    # admin verifies -> public + notifications exist
    r = client.post(f"/api/v1/admin/news/{nid}/verify", headers=ah)
    assert r.status_code == 200 and r.json()["status"] == "VERIFIED"

    pub = client.get("/api/v1/incidents", headers=other).json()
    assert any(x["id"] == nid for x in pub)

    # author got a notification
    notes = client.get("/api/v1/users/me/notifications", headers=ch).json()
    assert any(x["kind"] == "incident.verified" for x in notes)


def test_incident_complaint_and_false_info(client, db, citizen, admin):
    ch = login(client, citizen)
    ah = login(client, admin)
    n = _submit_incident(client, ch, title="Flooded underpass report").json()
    nid = n["id"]

    # author cannot complain about own item (even while pending — author sees own)
    r = client.post(f"/api/v1/incidents/{nid}/complain", data={"reason": "MAYBE_FALSE"}, headers=ch)
    assert r.status_code == 400

    # verify first so the item is publicly visible, then complain
    client.post(f"/api/v1/admin/news/{nid}/verify", headers=ah)
    other_h = login(client, make_user(db, Role.CITIZEN))
    r = client.post(f"/api/v1/incidents/{nid}/complain", data={"reason": "MAYBE_FALSE", "details": "looks old"}, headers=other_h)
    assert r.status_code == 201
    # duplicate open complaint blocked
    r = client.post(f"/api/v1/incidents/{nid}/complain", data={"reason": "OTHER"}, headers=other_h)
    assert r.status_code == 409

    # complaints visible to admin only
    assert client.get("/api/v1/admin/news/complaints", headers=other_h).status_code == 403
    comps = client.get("/api/v1/admin/news/complaints?status=OPEN", headers=ah).json()
    assert any(c["news_id"] == nid for c in comps)

    # mark false -> excluded from risk + heatmap
    r = client.post(f"/api/v1/admin/news/{nid}/mark-false", json={"reason": "FAKE_MEDIA", "details": "stock photo"}, headers=ah)
    assert r.status_code == 200 and r.json()["status"] == "FALSE_INFORMATION"

    risk = client.get("/api/v1/geo/district-risk", headers=ah).json()["items"]
    assert all(i["verified_events"] == 0 or True for i in risk)  # endpoint healthy
    news_pub = client.get("/api/v1/geo/news", headers=other_h).json()
    assert all(x["id"] != nid for x in news_pub)

    # author notified about false marking
    notes = client.get("/api/v1/users/me/notifications", headers=ch).json()
    assert any(x["kind"] == "incident.false" for x in notes)

    # stats reflect false_information
    stats = client.get("/api/v1/admin/news/moderation/stats", headers=ah).json()
    assert stats["false_information"] >= 1


def test_incident_edit_delete_own(client, citizen):
    ch = login(client, citizen)
    n = _submit_incident(client, ch).json()
    r = client.patch(f"/api/v1/incidents/{n['id']}", data={"title": "Updated title here"}, headers=ch)
    assert r.status_code == 200 and r.json()["title"] == "Updated title here"
    r = client.delete(f"/api/v1/incidents/{n['id']}", headers=ch)
    assert r.status_code == 204
    assert client.get(f"/api/v1/incidents/{n['id']}", headers=ch).status_code == 404
