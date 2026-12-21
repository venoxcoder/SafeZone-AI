import secrets
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.api.deps import get_db
from app.core.deps import require_role
from app.core.security import hash_password
from app.models import (
    AuditLog,
    District,
    OfficerProfile,
    Priority,
    Report,
    ReportAssignment,
    ReportCategory,
    ReportStatus,
    Role,
    User,
)
from app.schemas.admin import (
    AdminAnalyticsOut,
    AuditListOut,
    AuditLogOut,
    DistrictCreate,
    DistrictOut,
    DistrictUpdate,
    OfficerCreate,
    OfficerCreateOut,
    OfficerProfileOut,
    OfficerUpdate,
    ResetPasswordOut,
    UserAdminOut,
    UserListOut,
    UserRoleUpdate,
    UserStatusUpdate,
)
from app.schemas.report import AdminAssignReport, ReportDetailOut, ReportListOut, ReportOut
from app.services import audit_service, report_service
from app.services.serializers import report_detail_out, report_out

router = APIRouter()
AdminDep = require_role("ADMIN")


# ---------- helpers ----------

def _get_user_or_404(db: Session, user_id: str) -> User:
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=404, detail="User not found")
    return user


def _user_admin_out(db: Session, user: User, assigned: int = 0) -> UserAdminOut:
    profile = db.execute(select(OfficerProfile).where(OfficerProfile.user_id == user.id)).scalar_one_or_none()
    district_name = None
    if profile and profile.district_id:
        d = db.get(District, profile.district_id)
        district_name = d.name if d else None
    return UserAdminOut(
        id=user.id,
        full_name=user.full_name,
        email=user.email,
        username=user.username,
        role=user.role.value,
        is_active=user.is_active,
        created_at=user.created_at,
        district_id=profile.district_id if profile else None,
        district_name=district_name,
        badge_number=profile.badge_number if profile else None,
        assigned_reports=assigned,
    )


def _assigned_count(db: Session, user_id: str) -> int:
    return db.execute(
        select(func.count(Report.id)).where(Report.assigned_officer_id == user_id)
    ).scalar_one()


# ---------- dashboard / analytics ----------

@router.get("/dashboard", response_model=AdminAnalyticsOut)
def admin_dashboard(db: Session = Depends(get_db), user: User = Depends(AdminDep)):
    def count(model, *conds):
        q = select(func.count(model.id))
        for c in conds:
            q = q.where(c)
        return db.execute(q).scalar_one()

    by_cat = dict(
        db.execute(select(Report.category, func.count(Report.id)).group_by(Report.category)).all()
    )
    by_cat = {k.value if hasattr(k, "value") else str(k): v for k, v in by_cat.items()}
    by_dist_rows = db.execute(
        select(District.name, func.count(Report.id))
        .outerjoin(Report, Report.district_id == District.id)
        .group_by(District.id, District.name)
    ).all()
    by_status = dict(db.execute(select(Report.status, func.count(Report.id)).group_by(Report.status)).all())
    by_status = {k.value if hasattr(k, "value") else str(k): v for k, v in by_status.items()}

    return AdminAnalyticsOut(
        total_citizens=count(User, User.role == Role.CITIZEN),
        total_officers=count(User, User.role == Role.OFFICER),
        total_admins=count(User, User.role == Role.ADMIN),
        total_reports=count(Report),
        new_reports=count(Report, Report.status == ReportStatus.NEW),
        in_progress_reports=count(Report, Report.status.in_([ReportStatus.ASSIGNED, ReportStatus.IN_PROGRESS])),
        resolved_reports=count(Report, Report.status.in_([ReportStatus.RESOLVED, ReportStatus.CLOSED])),
        reports_by_category=by_cat,
        reports_by_district={name: v for name, v in by_dist_rows},
        reports_by_status=by_status,
    )


# ---------- districts ----------

@router.get("/districts", response_model=list[DistrictOut])
def list_districts(db: Session = Depends(get_db), user: User = Depends(AdminDep)):
    return db.execute(select(District).order_by(District.name)).scalars().all()


@router.post("/districts", response_model=DistrictOut, status_code=status.HTTP_201_CREATED)
def create_district(payload: DistrictCreate, db: Session = Depends(get_db), user: User = Depends(AdminDep)):
    if db.execute(select(District).where(or_(District.name == payload.name, District.code == payload.code))).first():
        raise HTTPException(status_code=409, detail="District name or code already exists")
    district = District(name=payload.name, code=payload.code)
    db.add(district)
    db.commit()
    db.refresh(district)
    audit_service.audit(db, actor_id=user.id, action="district.create", entity_type="district", entity_id=district.id,
                        details={"name": district.name, "code": district.code})
    return district


@router.patch("/districts/{district_id}", response_model=DistrictOut)
def update_district(district_id: str, payload: DistrictUpdate, db: Session = Depends(get_db), user: User = Depends(AdminDep)):
    district = db.get(District, district_id)
    if district is None:
        raise HTTPException(status_code=404, detail="District not found")
    if payload.name is not None:
        district.name = payload.name
    if payload.code is not None:
        district.code = payload.code
    db.commit()
    db.refresh(district)
    audit_service.audit(db, actor_id=user.id, action="district.update", entity_type="district", entity_id=district.id)
    return district


# ---------- users ----------

@router.get("/users", response_model=UserListOut)
def list_users(
    search: Optional[str] = None,
    role: Optional[Role] = None,
    is_active: Optional[bool] = None,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
    user: User = Depends(AdminDep),
):
    q = select(User)
    if search:
        like = f"%{search}%"
        q = q.where(or_(User.full_name.ilike(like), User.username.ilike(like), User.email.ilike(like)))
    if role:
        q = q.where(User.role == role)
    if is_active is not None:
        q = q.where(User.is_active == is_active)

    total = db.execute(select(func.count()).select_from(q.subquery())).scalar_one()
    users = db.execute(q.order_by(User.created_at.desc()).offset((page - 1) * page_size).limit(page_size)).scalars().all()
    return UserListOut(
        items=[_user_admin_out(db, u, _assigned_count(db, u.id) if u.role == Role.OFFICER else 0) for u in users],
        total=total, page=page, page_size=page_size,
    )


@router.post("/officers", response_model=OfficerCreateOut, status_code=status.HTTP_201_CREATED)
def create_officer(payload: OfficerCreate, db: Session = Depends(get_db), user: User = Depends(AdminDep)):
    """Admin-only officer provisioning. Generates a one-time temp password when
    none is supplied; it is returned exactly once and never stored in plain text."""
    email = payload.email.lower()
    if db.execute(select(User.id).where(or_(User.email == email, User.username == payload.username))).first():
        raise HTTPException(status_code=409, detail="Email or username already exists")
    if payload.district_id and db.get(District, payload.district_id) is None:
        raise HTTPException(status_code=404, detail="District not found")

    temp_password = payload.password or secrets.token_urlsafe(12)
    new_user = User(
        full_name=payload.full_name,
        email=email,
        username=payload.username,
        password_hash=hash_password(temp_password),
        role=Role.OFFICER,
        is_active=True,
    )
    db.add(new_user)
    db.flush()
    db.add(OfficerProfile(
        user_id=new_user.id,
        district_id=payload.district_id,
        badge_number=payload.badge_number,
        phone=payload.phone,
    ))
    db.commit()
    db.refresh(new_user)
    audit_service.audit(db, actor_id=user.id, action="user.create_officer", entity_type="user",
                        entity_id=new_user.id, details={"username": new_user.username, "district_id": payload.district_id})
    return OfficerCreateOut(
        user=_user_admin_out(db, new_user),
        temp_password=None if payload.password else temp_password,
    )


@router.get("/users/{user_id}", response_model=UserAdminOut)
def get_user(user_id: str, db: Session = Depends(get_db), admin: User = Depends(AdminDep)):
    target = _get_user_or_404(db, user_id)
    return _user_admin_out(db, target, _assigned_count(db, target.id) if target.role == Role.OFFICER else 0)


@router.patch("/users/{user_id}", response_model=UserAdminOut)
def update_user_status(
    user_id: str,
    payload: UserStatusUpdate,
    db: Session = Depends(get_db),
    admin: User = Depends(AdminDep),
):
    target = _get_user_or_404(db, user_id)
    if target.id == admin.id:
        raise HTTPException(status_code=400, detail="Cannot deactivate your own account")
    if target.role == Role.ADMIN and not payload.is_active:
        # Prevent locking out the last admin.
        admins = db.execute(select(func.count(User.id)).where(User.role == Role.ADMIN, User.is_active == True)).scalar_one()  # noqa: E712
        if admins <= 1:
            raise HTTPException(status_code=400, detail="Cannot deactivate the last active admin")
    target.is_active = payload.is_active
    db.commit()
    db.refresh(target)
    audit_service.audit(db, actor_id=admin.id, action="user.status_change", entity_type="user", entity_id=target.id,
                        details={"is_active": payload.is_active})
    return _user_admin_out(db, target, _assigned_count(db, target.id) if target.role == Role.OFFICER else 0)


@router.patch("/users/{user_id}/role", response_model=UserAdminOut)
def update_user_role(
    user_id: str,
    payload: UserRoleUpdate,
    db: Session = Depends(get_db),
    admin: User = Depends(AdminDep),
):
    target = _get_user_or_404(db, user_id)
    new_role = Role(payload.role)
    if target.id == admin.id and new_role != Role.ADMIN:
        raise HTTPException(status_code=400, detail="Cannot remove your own admin role")
    if target.role == Role.ADMIN and new_role != Role.ADMIN:
        admins = db.execute(select(func.count(User.id)).where(User.role == Role.ADMIN, User.is_active == True)).scalar_one()  # noqa: E712
        if admins <= 1:
            raise HTTPException(status_code=400, detail="Cannot demote the last active admin")
    old_role = target.role
    target.role = new_role
    db.commit()
    db.refresh(target)
    audit_service.audit(db, actor_id=admin.id, action="user.role_change", entity_type="user", entity_id=target.id,
                        details={"old_role": old_role.value, "new_role": new_role.value})
    return _user_admin_out(db, target, _assigned_count(db, target.id) if new_role == Role.OFFICER else 0)


@router.post("/users/{user_id}/reset-password", response_model=ResetPasswordOut)
def reset_password(user_id: str, db: Session = Depends(get_db), admin: User = Depends(AdminDep)):
    """Secure reset: generates a new temporary password, returns it ONCE.
    Existing password hashes are never exposed or reversible."""
    target = _get_user_or_404(db, user_id)
    temp_password = secrets.token_urlsafe(12)
    target.password_hash = hash_password(temp_password)
    # Invalidate all existing sessions for safety.
    from app.models import TokenSession
    from datetime import datetime, timezone

    for s in db.execute(select(TokenSession).where(TokenSession.user_id == target.id, TokenSession.revoked_at.is_(None))).scalars():
        s.revoked_at = datetime.now(timezone.utc)
    db.commit()
    audit_service.audit(db, actor_id=admin.id, action="user.reset_password", entity_type="user", entity_id=target.id)
    return ResetPasswordOut(temp_password=temp_password)


# ---------- officers ----------

@router.get("/officers", response_model=list[UserAdminOut])
def list_officers(db: Session = Depends(get_db), user: User = Depends(AdminDep)):
    officers = db.execute(select(User).where(User.role == Role.OFFICER).order_by(User.full_name)).scalars().all()
    return [_user_admin_out(db, o, _assigned_count(db, o.id)) for o in officers]


@router.patch("/officers/{user_id}", response_model=UserAdminOut)
def update_officer(
    user_id: str,
    payload: OfficerUpdate,
    db: Session = Depends(get_db),
    admin: User = Depends(AdminDep),
):
    target = _get_user_or_404(db, user_id)
    if target.role != Role.OFFICER:
        raise HTTPException(status_code=400, detail="User is not an officer")
    profile = db.execute(select(OfficerProfile).where(OfficerProfile.user_id == target.id)).scalar_one_or_none()
    if profile is None:
        profile = OfficerProfile(user_id=target.id)
        db.add(profile)
    if payload.district_id is not None:
        if payload.district_id and db.get(District, payload.district_id) is None:
            raise HTTPException(status_code=404, detail="District not found")
        profile.district_id = payload.district_id or None
    if payload.badge_number is not None:
        profile.badge_number = payload.badge_number
    if payload.phone is not None:
        profile.phone = payload.phone
    db.commit()
    db.refresh(target)
    audit_service.audit(db, actor_id=admin.id, action="officer.update", entity_type="user", entity_id=target.id,
                        details=payload.model_dump(exclude_unset=True))
    return _user_admin_out(db, target, _assigned_count(db, target.id))


# ---------- reports (admin) ----------

@router.get("/reports", response_model=ReportListOut)
def admin_list_reports(
    status_filter: Optional[ReportStatus] = Query(default=None, alias="status"),
    category: Optional[ReportCategory] = None,
    district_id: Optional[str] = None,
    priority: Optional[Priority] = None,
    assigned_officer_id: Optional[str] = None,
    q: Optional[str] = None,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
    user: User = Depends(AdminDep),
):
    qy = select(Report)
    if status_filter:
        qy = qy.where(Report.status == status_filter)
    if category:
        qy = qy.where(Report.category == category)
    if district_id:
        qy = qy.where(Report.district_id == district_id)
    if priority:
        qy = qy.where(Report.priority == priority)
    if assigned_officer_id:
        qy = qy.where(Report.assigned_officer_id == assigned_officer_id)
    if q:
        like = f"%{q}%"
        qy = qy.where(or_(Report.description.ilike(like), Report.report_number.ilike(like), Report.location_text.ilike(like)))

    total = db.execute(select(func.count()).select_from(qy.subquery())).scalar_one()
    rows = db.execute(qy.order_by(Report.created_at.desc()).offset((page - 1) * page_size).limit(page_size)).scalars().all()
    return ReportListOut(items=[report_out(db, r) for r in rows], total=total, page=page, page_size=page_size)


@router.get("/reports/{report_id}", response_model=ReportDetailOut)
def admin_get_report(report_id: str, db: Session = Depends(get_db), user: User = Depends(AdminDep)):
    report = db.get(Report, report_id) or db.execute(
        select(Report).where(Report.report_number == report_id)
    ).scalar_one_or_none()
    if report is None:
        raise HTTPException(status_code=404, detail="Report not found")
    return report_detail_out(db, report)


@router.post("/reports/{report_id}/assign", response_model=ReportOut)
def assign_report(
    report_id: str,
    payload: AdminAssignReport,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(AdminDep),
):
    report = db.get(Report, report_id) or db.execute(
        select(Report).where(Report.report_number == report_id)
    ).scalar_one_or_none()
    if report is None:
        raise HTTPException(status_code=404, detail="Report not found")
    officer = _get_user_or_404(db, payload.officer_id)
    if officer.role != Role.OFFICER:
        raise HTTPException(status_code=400, detail="Target user is not an officer")
    report_service.assign_report(db, report, officer, assigned_by=admin)
    audit_service.audit(db, actor_id=admin.id, action="report.assign", entity_type="report", entity_id=report.id,
                        details={"officer_id": officer.id}, ip_address=request.client.host if request.client else None)
    return report_out(db, report)


# ---------- audit ----------

@router.get("/audit-logs", response_model=AuditListOut)
def list_audit_logs(
    action: Optional[str] = None,
    entity_type: Optional[str] = None,
    actor_id: Optional[str] = None,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
    user: User = Depends(AdminDep),
):
    q = select(AuditLog)
    if action:
        q = q.where(AuditLog.action == action)
    if entity_type:
        q = q.where(AuditLog.entity_type == entity_type)
    if actor_id:
        q = q.where(AuditLog.actor_id == actor_id)

    total = db.execute(select(func.count()).select_from(q.subquery())).scalar_one()
    rows = db.execute(q.order_by(AuditLog.created_at.desc()).offset((page - 1) * page_size).limit(page_size)).scalars().all()
    items = []
    for a in rows:
        actor = db.get(User, a.actor_id) if a.actor_id else None
        items.append(AuditLogOut(
            id=a.id, actor_id=a.actor_id, actor_name=actor.full_name if actor else None,
            action=a.action, entity_type=a.entity_type, entity_id=a.entity_id,
            details=a.details, ip_address=a.ip_address, created_at=a.created_at,
        ))
    return AuditListOut(items=items, total=total, page=page, page_size=page_size)
