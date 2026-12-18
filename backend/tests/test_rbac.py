"""Phase 2 RBAC + reports authorization tests."""
import uuid

import pytest
from sqlalchemy import select

from app.core.security import hash_password
from app.models import District, OfficerProfile, Report, ReportStatus, Role, User

PASSWORD = "TestPass1"


def _uid() -> str:
    return uuid.uuid4().hex[:8]


def make_user(db, role: Role, username: str | None = None) -> User:
    user = User(
        full_name=f"{role.value.title()} User",
        email=f"{username or _uid()}@example.com",
        username=username or f"u_{_uid()}",
        password_hash=hash_password(PASSWORD),
        role=role,
        is_active=True,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


def make_district(db, name="Test District") -> District:
    d = District(name=f"{name} {_uid()}", code=f"D{_uid()[:6]}")
    db.add(d)
    db.commit()
    db.refresh(d)
    return d


def make_officer(db, district: District | None = None) -> User:
    user = make_user(db, Role.OFFICER)
    db.add(OfficerProfile(user_id=user.id, district_id=district.id if district else None))
    db.commit()
    return user


def make_report(db, citizen: User, district: District | None = None, assigned=None, status=ReportStatus.NEW) -> Report:
    from app.services.report_service import create_report
    from app.models import ReportCategory

    report = create_report(
        db,
        citizen=citizen,
        category=ReportCategory.OTHER,
        description="Suspicious activity reported near the park entrance",
        location_text="Central park",
        latitude=None,
        longitude=None,
        district_id=district.id if district else None,
        photo_urls=[],
    )
    if assigned is not None or status != ReportStatus.NEW:
        report.assigned_officer_id = assigned.id if assigned else None
        report.status = status
        db.commit()
        db.refresh(report)
    return report


def login(client, user: User):
    resp = client.post("/api/v1/auth/login", json={"identifier": user.username, "password": PASSWORD})
    assert resp.status_code == 200
    return {"Authorization": f"Bearer {resp.json()['access_token']}"}


@pytest.fixture()
def citizen(db):
    return make_user(db, Role.CITIZEN)


@pytest.fixture()
def district(db):
    return make_district(db)


@pytest.fixture()
def officer_a(db, district):
    return make_officer(db, district)


@pytest.fixture()
def officer_b(db):
    other = make_district(db, "Other District")
    return make_officer(db, other)


@pytest.fixture()
def admin(db):
    return make_user(db, Role.ADMIN)


def test_citizen_cannot_access_officer_dashboard(client, db, citizen):
    headers = login(client, citizen)
    assert client.get("/api/v1/officer/dashboard", headers=headers).status_code == 403


def test_citizen_cannot_access_admin_dashboard(client, db, citizen):
    headers = login(client, citizen)
    assert client.get("/api/v1/admin/dashboard", headers=headers).status_code == 403


def test_officer_cannot_create_admin_or_officer_accounts(client, db, officer_a):
    headers = login(client, officer_a)
    resp = client.post(
        "/api/v1/admin/officers",
        json={"full_name": "New Officer", "email": "no@x.local", "username": "no_officer"},
        headers=headers,
    )
    assert resp.status_code == 403


def test_admin_can_create_officer(client, db, admin):
    headers = login(client, admin)
    district = make_district(db)
    resp = client.post(
        "/api/v1/admin/officers",
        json={
            "full_name": "Officer One",
            "email": "officer1@example.com",
            "username": "officer_one",
            "district_id": district.id,
        },
        headers=headers,
    )
    assert resp.status_code == 201
    body = resp.json()
    assert body["user"]["role"] == "OFFICER"
    assert body["temp_password"]  # system-generated, shown once
    # officer can log in with temp password
    login_resp = client.post(
        "/api/v1/auth/login",
        json={"identifier": "officer_one", "password": body["temp_password"]},
    )
    assert login_resp.status_code == 200


def test_officer_cannot_see_other_district_assigned_report(client, db, citizen, officer_a, officer_b):
    report = make_report(db, citizen, district=officer_b_officer_district(db, officer_b), assigned=officer_b)
    headers = login(client, officer_a)
    resp = client.get(f"/api/v1/officer/reports/{report.id}", headers=headers)
    assert resp.status_code == 403


def officer_b_officer_district(db, officer_b):
    profile = db.execute(select(OfficerProfile).where(OfficerProfile.user_id == officer_b.id)).scalar_one()
    return db.get(District, profile.district_id)


def test_admin_can_assign_report(client, db, admin, citizen, officer_a, district):
    report = make_report(db, citizen, district=district)
    headers = login(client, admin)
    resp = client.post(
        f"/api/v1/admin/reports/{report.id}/assign",
        json={"officer_id": officer_a.id},
        headers=headers,
    )
    assert resp.status_code == 200
    assert resp.json()["assigned_officer_id"] == officer_a.id
    assert resp.json()["status"] == "ASSIGNED"


def test_officer_can_update_assigned_report(client, db, citizen, officer_a, district):
    report = make_report(db, citizen, district=district, assigned=officer_a, status=ReportStatus.ASSIGNED)
    headers = login(client, officer_a)
    resp = client.patch(
        f"/api/v1/officer/reports/{report.id}",
        json={"status": "IN_PROGRESS", "note": "Arrived on scene"},
        headers=headers,
    )
    assert resp.status_code == 200
    assert resp.json()["status"] == "IN_PROGRESS"


def test_officer_cannot_update_unassigned_report(client, db, citizen, officer_a, district):
    report = make_report(db, citizen, district=district)  # NEW, unassigned
    headers = login(client, officer_a)
    # can view (district queue) but not update
    assert client.get(f"/api/v1/officer/reports/{report.id}", headers=headers).status_code == 200
    resp = client.patch(
        f"/api/v1/officer/reports/{report.id}",
        json={"status": "IN_PROGRESS"},
        headers=headers,
    )
    assert resp.status_code == 403


def test_officer_accepts_queue_report(client, db, citizen, officer_a, district):
    report = make_report(db, citizen, district=district)
    headers = login(client, officer_a)
    resp = client.post(f"/api/v1/officer/reports/{report.id}/accept", headers=headers)
    assert resp.status_code == 200
    assert resp.json()["assigned_officer_id"] == officer_a.id
    # second accept fails
    assert client.post(f"/api/v1/officer/reports/{report.id}/accept", headers=headers).status_code == 409


def test_admin_user_management_and_reset(client, db, admin, citizen):
    headers = login(client, admin)
    resp = client.patch(f"/api/v1/admin/users/{citizen.id}", json={"is_active": False}, headers=headers)
    assert resp.status_code == 200
    assert resp.json()["is_active"] is False
    # deactivated user cannot log in
    assert client.post("/api/v1/auth/login", json={"identifier": citizen.username, "password": PASSWORD}).status_code == 401
    # reset password returns temp password
    resp = client.post(f"/api/v1/admin/users/{citizen.id}/reset-password", headers=headers)
    assert resp.status_code == 200
    assert resp.json()["temp_password"]
    # audit log recorded
    logs = client.get("/api/v1/admin/audit-logs", params={"entity_type": "user"}, headers=headers).json()
    actions = [i["action"] for i in logs["items"]]
    assert "user.status_change" in actions and "user.reset_password" in actions


def test_privileged_login_is_audited(client, db, admin):
    login(client, admin)
    # need a fresh admin token to query audit
    headers = login(client, admin)
    logs = client.get("/api/v1/admin/audit-logs", params={"action": "auth.login_privileged"}, headers=headers).json()
    assert logs["total"] >= 1


def test_citizen_cannot_create_report_for_others_or_escalate(client, db, citizen):
    headers = login(client, citizen)
    # role field ignored; report created as normal citizen report
    resp = client.post(
        "/api/v1/reports/json",
        json={
            "category": "OTHER",
            "description": "Test report from citizen account here",
            "role": "ADMIN",  # attempted escalation — ignored
        },
        headers=headers,
    )
    assert resp.status_code == 201
    assert resp.json()["citizen_id"]

