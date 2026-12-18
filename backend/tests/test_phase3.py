"""Phase 3 tests: mahalla geo-locate, home vs current mahalla, territory
assessments (AI vs officer separation), RBAC, admin review/restore."""
import uuid

import pytest
from sqlalchemy import select

from app.core.security import hash_password
from app.models import (
    AssessmentStatus,
    District,
    Mahalla,
    OfficerProfile,
    Role,
    TerritoryAssessment,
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


def make_district(db) -> District:
    d = District(name=f"Dist {_uid()}", code=f"D{_uid()[:6]}")
    db.add(d)
    db.commit()
    db.refresh(d)
    return d


def make_mahalla(db, district: District, with_geometry=True) -> Mahalla:
    # unit square around (41.3, 69.2) — Tashkent-ish coordinates
    geometry = {
        "type": "Polygon",
        "coordinates": [[[69.2, 41.3], [69.21, 41.3], [69.21, 41.31], [69.2, 41.31], [69.2, 41.3]]],
    } if with_geometry else None
    m = Mahalla(name=f"Mahalla {_uid()}", district_id=district.id, region="Toshkent", geometry=geometry)
    db.add(m)
    db.commit()
    db.refresh(m)
    return m


def make_officer(db, mahalla: Mahalla | None = None) -> User:
    u = make_user(db, Role.OFFICER)
    db.add(OfficerProfile(user_id=u.id, mahalla_id=mahalla.id if mahalla else None))
    db.commit()
    return u


def login(client, user: User):
    r = client.post("/api/v1/auth/login", json={"identifier": user.username, "password": PASSWORD})
    assert r.status_code == 200
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


@pytest.fixture()
def admin(db):
    return make_user(db, Role.ADMIN)


@pytest.fixture()
def citizen(db):
    return make_user(db, Role.CITIZEN)


# ---------- Module 1: locate ----------

def test_locate_inside_mahalla(client, db, citizen):
    d = make_district(db)
    m = make_mahalla(db, d)
    headers = login(client, citizen)
    r = client.get("/api/v1/mahallas/locate", params={"lat": 41.305, "lon": 69.205}, headers=headers)
    assert r.status_code == 200
    data = r.json()
    assert data["reason"] == "matched"
    assert data["mahalla"]["id"] == m.id
    assert data["mahalla"]["district_name"] == d.name


def test_locate_outside_known_mahallas(client, db, citizen):
    d = make_district(db)
    make_mahalla(db, d)
    headers = login(client, citizen)
    r = client.get("/api/v1/mahallas/locate", params={"lat": 0.0, "lon": 0.0}, headers=headers)
    assert r.status_code == 200
    assert r.json()["reason"] == "outside_known_mahallas"
    assert r.json()["mahalla"] is None


def test_locate_no_boundaries(client, db, citizen):
    d = make_district(db)
    make_mahalla(db, d, with_geometry=False)
    headers = login(client, citizen)
    r = client.get("/api/v1/mahallas/locate", params={"lat": 41.3, "lon": 69.2}, headers=headers)
    assert r.status_code == 200
    assert r.json()["reason"] == "no_boundary_data"
    assert r.json()["boundaries_available"] is False


# ---------- Module 2: home vs current ----------

def test_home_mahalla_persists_and_differs_from_current(client, db, citizen):
    d1, d2 = make_district(db), make_district(db)
    home = make_mahalla(db, d1)
    # second mahalla far away so GPS "travel" lands outside home polygon
    current = Mahalla(
        name=f"Far {_uid()}", district_id=d2.id, region="Toshkent",
        geometry={"type": "Polygon", "coordinates": [[[50.0, 50.0], [50.01, 50.0], [50.01, 50.01], [50.0, 50.01], [50.0, 50.0]]]},
    )
    db.add(current)
    db.commit()
    db.refresh(current)

    headers = login(client, citizen)
    # set home mahalla
    r = client.put("/api/v1/citizens/me/home-mahalla", json={"mahalla_id": home.id}, headers=headers)
    assert r.status_code == 200
    assert r.json()["home_mahalla_id"] == home.id

    # "travel": GPS now inside `current`, home stays `home`
    r = client.get("/api/v1/citizens/me/location-context", params={"lat": 50.005, "lon": 50.005}, headers=headers)
    assert r.status_code == 200
    data = r.json()
    assert data["current_mahalla"]["id"] == current.id
    assert data["home_mahalla"]["id"] == home.id
    assert data["is_home_mahalla"] is False

    # GPS back home
    r = client.get("/api/v1/citizens/me/location-context", params={"lat": 41.305, "lon": 69.205}, headers=headers)
    data = r.json()
    assert data["current_mahalla"]["id"] == home.id
    assert data["is_home_mahalla"] is True


def test_home_mahalla_manual_only(client, db, citizen):
    """Home mahalla must not change when GPS location changes."""
    d = make_district(db)
    home = make_mahalla(db, d)
    headers = login(client, citizen)
    client.put("/api/v1/citizens/me/home-mahalla", json={"mahalla_id": home.id}, headers=headers)
    # query a location far away — home must remain
    client.get("/api/v1/citizens/me/location-context", params={"lat": 50.005, "lon": 50.005}, headers=headers)
    me = client.get("/api/v1/users/me", headers=headers).json()
    assert me["home_mahalla_id"] == home.id


# ---------- Module 4/5/6: territory assessments ----------

def test_officer_territory_flow(client, db, admin):
    d = make_district(db)
    m = make_mahalla(db, d)
    officer = make_officer(db)
    admin_h = login(client, admin)
    officer_h = login(client, officer)

    # assign territory
    r = client.post(f"/api/v1/admin/officers/{officer.id}/territory", json={"mahalla_id": m.id}, headers=admin_h)
    assert r.status_code == 200

    # officer sees territory with AI assessment
    r = client.get("/api/v1/officer/territory", headers=officer_h)
    assert r.status_code == 200
    data = r.json()
    assert data["mahalla"]["id"] == m.id
    assert "ai_assessment" in data
    assert data["ai_assessment"]["color"] in ("RED", "YELLOW", "GREEN")

    # submit assessment
    r = client.post(
        "/api/v1/officer/territory/assessments",
        json={"color": "YELLOW", "explanation": "Broken street lights", "problems": ["street lights"], "photo_urls": []},
        headers=officer_h,
    )
    assert r.status_code == 201
    a1 = r.json()
    assert a1["color"] == "YELLOW"
    assert a1["is_current"] is True

    # second assessment — history keeps both, AI untouched
    r = client.post(
        "/api/v1/officer/territory/assessments",
        json={"color": "GREEN", "explanation": "Improved after repairs", "problems": []},
        headers=officer_h,
    )
    assert r.status_code == 201
    a2 = r.json()

    r = client.get("/api/v1/officer/territory", headers=officer_h)
    data = r.json()
    assert len(data["history"]) == 2
    assert data["current_assessment"]["id"] == a2["id"]
    old = [h for h in data["history"] if h["id"] == a1["id"]][0]
    assert old["is_current"] is False
    # AI assessment still independent
    assert data["ai_assessment"]["color"] != "MANUAL"


def test_officer_without_territory_forbidden(client, db):
    officer = make_officer(db)  # no mahalla assigned
    headers = login(client, officer)
    assert client.get("/api/v1/officer/territory", headers=headers).status_code == 403
    assert client.post("/api/v1/officer/territory/assessments", json={"color": "RED", "explanation": "valid text"}, headers=headers).status_code == 403


def test_officer_cannot_touch_other_territory(client, db, admin):
    """Assessments always apply to the officer's OWN assigned mahalla —
    there is no parameter to target another territory."""
    d = make_district(db)
    m1, m2 = make_mahalla(db, d), make_mahalla(db, d)
    off1, off2 = make_officer(db), make_officer(db)
    admin_h = login(client, admin)
    client.post(f"/api/v1/admin/officers/{off1.id}/territory", json={"mahalla_id": m1.id}, headers=admin_h)
    client.post(f"/api/v1/admin/officers/{off2.id}/territory", json={"mahalla_id": m2.id}, headers=admin_h)

    h2 = login(client, off2)
    r = client.post("/api/v1/officer/territory/assessments", json={"color": "RED", "explanation": "test"}, headers=h2)
    assert r.status_code == 201
    assert r.json()["mahalla_id"] == m2.id  # landed on own territory only


def test_admin_assessment_review_flow(client, db, admin):
    d = make_district(db)
    m = make_mahalla(db, d)
    officer = make_officer(db)
    admin_h = login(client, admin)
    officer_h = login(client, officer)
    client.post(f"/api/v1/admin/officers/{officer.id}/territory", json={"mahalla_id": m.id}, headers=admin_h)

    client.post("/api/v1/officer/territory/assessments", json={"color": "RED", "explanation": "first"}, headers=officer_h)
    r = client.post("/api/v1/officer/territory/assessments", json={"color": "GREEN", "explanation": "second"}, headers=officer_h)
    a2 = r.json()

    # reject current -> previous non-rejected becomes current
    r = client.post(f"/api/v1/admin/assessments/{a2['id']}/reject", json={"reason": "wrong"}, headers=admin_h)
    assert r.status_code == 200
    assert r.json()["status"] == "REJECTED"

    r = client.get("/api/v1/officer/territory", headers=officer_h)
    data = r.json()
    assert data["current_assessment"]["explanation"] == "first"

    # restore rejected? rejected cannot be restored
    r = client.post(f"/api/v1/admin/assessments/{a2['id']}/restore", headers=admin_h)
    assert r.status_code == 409

    # verify the current one
    cur_id = data["current_assessment"]["id"]
    r = client.post(f"/api/v1/admin/assessments/{cur_id}/verify", headers=admin_h)
    assert r.status_code == 200
    assert r.json()["status"] == "VERIFIED"


def test_discrepancy_detection(client, db, admin):
    d = make_district(db)
    m = make_mahalla(db, d)
    officer = make_officer(db)
    admin_h = login(client, admin)
    officer_h = login(client, officer)
    client.post(f"/api/v1/admin/officers/{officer.id}/territory", json={"mahalla_id": m.id}, headers=admin_h)
    # with zero reports AI score = 100 -> GREEN; officer says RED -> discrepancy
    client.post("/api/v1/officer/territory/assessments", json={"color": "RED", "explanation": "bad area"}, headers=officer_h)
    r = client.get("/api/v1/admin/discrepancies", headers=admin_h)
    assert r.status_code == 200
    items = r.json()
    assert any(i["mahalla_id"] == m.id and i["ai_color"] == "GREEN" and i["officer_color"] == "RED" for i in items)


# ---------- RBAC ----------

def test_citizen_cannot_access_territory_or_admin_geo(client, db, citizen):
    h = login(client, citizen)
    assert client.get("/api/v1/officer/territory", headers=h).status_code == 403
    assert client.get("/api/v1/admin/mahallas", headers=h).status_code == 403
    assert client.get("/api/v1/admin/discrepancies", headers=h).status_code == 403


def test_officer_cannot_access_admin_geo(client, db):
    officer = make_officer(db)
    h = login(client, officer)
    assert client.get("/api/v1/admin/mahallas", headers=h).status_code == 403
    assert client.post("/api/v1/admin/mahallas", json={"name": "X", "district_id": "x"}, headers=h).status_code == 403


def test_mahalla_detail_shows_both_assessments(client, db, admin):
    d = make_district(db)
    m = make_mahalla(db, d)
    officer = make_officer(db)
    admin_h = login(client, admin)
    officer_h = login(client, officer)
    citizen = make_user(db, Role.CITIZEN)
    citizen_h = login(client, citizen)
    client.post(f"/api/v1/admin/officers/{officer.id}/territory", json={"mahalla_id": m.id}, headers=admin_h)
    client.post("/api/v1/officer/territory/assessments", json={"color": "YELLOW", "explanation": "looks ok"}, headers=officer_h)

    r = client.get(f"/api/v1/mahallas/{m.id}", headers=citizen_h)
    assert r.status_code == 200
    data = r.json()
    assert data["ai_assessment"]["score"] == 100  # no reports -> perfect score, low confidence
    assert data["current_assessment"]["color"] == "YELLOW"
    assert data["current_assessment"]["officer_name"]


def test_admin_crud_mahalla_and_contacts(client, db, admin):
    d = make_district(db)
    admin_h = login(client, admin)
    r = client.post("/api/v1/admin/mahallas", json={
        "name": "Test Mahalla", "district_id": d.id, "region": "Toshkent",
        "geometry": {"type": "Polygon", "coordinates": [[[69.0, 41.0], [69.01, 41.0], [69.01, 41.01], [69.0, 41.01], [69.0, 41.0]]]},
    }, headers=admin_h)
    assert r.status_code == 201
    mid = r.json()["id"]

    r = client.post(f"/api/v1/admin/mahallas/{mid}/contacts", json={
        "kind": "PREVENTION_INSPECTOR", "name": "Inspector One", "phone": "+998901112233",
    }, headers=admin_h)
    assert r.status_code == 201
    cid = r.json()["id"]

    r = client.patch(f"/api/v1/admin/contacts/{cid}", json={"phone": "+998909998877"}, headers=admin_h)
    assert r.status_code == 200
    assert r.json()["phone"] == "+998909998877"

    # geojson endpoint exposes it
    citizen = make_user(db, Role.CITIZEN)
    citizen_h = login(client, citizen)
    r = client.get("/api/v1/mahallas/geojson", headers=citizen_h)
    assert r.status_code == 200
    feats = r.json()["features"]
    assert any(f["properties"]["id"] == mid for f in feats)
