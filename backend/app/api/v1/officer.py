from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import and_, func, or_, select
from sqlalchemy.orm import Session

from app.api.deps import get_db
from app.core.deps import require_role
from app.models import Report, ReportCategory, ReportStatus, User
from app.schemas.report import (
    HistoryOut,
    NoteCreate,
    NoteOut,
    OfficerUpdateReport,
    ReportDetailOut,
    ReportListOut,
    ReportOut,
)
from app.services import audit_service, report_service
from app.services.serializers import report_detail_out, report_out

router = APIRouter()
OfficerDep = require_role("OFFICER")


def _officer_profile(db: Session, user: User):
    profile = report_service.get_officer_profile(db, user)
    if profile is None:
        raise HTTPException(status_code=403, detail="No officer profile assigned")
    return profile


def _scoped_query(db: Session, user: User):
    """Reports an officer may see: assigned to them, or unassigned in their district."""
    profile = _officer_profile(db, user)
    return select(Report).where(
        or_(
            Report.assigned_officer_id == user.id,
            and_(
                Report.assigned_officer_id.is_(None),
                Report.district_id == profile.district_id,
            ),
        )
    )


@router.get("/dashboard")
def officer_dashboard(db: Session = Depends(get_db), user: User = Depends(OfficerDep)):
    profile = _officer_profile(db, user)
    base = _scoped_query(db, user)

    def c(*conds):
        q = base
        for cond in conds:
            q = q.where(cond)
        return db.execute(select(func.count(Report.id)).select_from(q.subquery())).scalar_one()

    return {
        "assigned_reports": c(Report.assigned_officer_id == user.id),
        "new_reports": c(Report.status == ReportStatus.NEW),
        "in_progress": c(Report.status.in_([ReportStatus.ASSIGNED, ReportStatus.IN_PROGRESS])),
        "resolved": c(Report.status.in_([ReportStatus.RESOLVED, ReportStatus.CLOSED])),
        "high_priority": c(Report.priority.in_(["HIGH", "CRITICAL"])),
        "district_id": profile.district_id,
    }


@router.get("/reports", response_model=ReportListOut)
def list_reports(
    status_filter: Optional[ReportStatus] = Query(default=None, alias="status"),
    category: Optional[ReportCategory] = None,
    q: Optional[str] = None,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
    user: User = Depends(OfficerDep),
):
    qy = _scoped_query(db, user)
    if status_filter:
        qy = qy.where(Report.status == status_filter)
    if category:
        qy = qy.where(Report.category == category)
    if q:
        like = f"%{q}%"
        qy = qy.where(or_(Report.description.ilike(like), Report.report_number.ilike(like), Report.location_text.ilike(like)))

    total = db.execute(select(func.count()).select_from(qy.subquery())).scalar_one()
    rows = (
        db.execute(qy.order_by(Report.created_at.desc()).offset((page - 1) * page_size).limit(page_size))
        .scalars()
        .all()
    )
    return ReportListOut(items=[report_out(db, r) for r in rows], total=total, page=page, page_size=page_size)


def _get_scoped_report(db: Session, user: User, report_id: str) -> Report:
    report = db.get(Report, report_id) or db.execute(
        select(Report).where(Report.report_number == report_id)
    ).scalar_one_or_none()
    if report is None:
        raise HTTPException(status_code=404, detail="Report not found")
    if not report_service.officer_can_view(db, user, report):
        raise HTTPException(status_code=403, detail="Report not in your district or not assigned to you")
    return report


@router.get("/reports/{report_id}", response_model=ReportDetailOut)
def get_report(report_id: str, db: Session = Depends(get_db), user: User = Depends(OfficerDep)):
    return report_detail_out(db, _get_scoped_report(db, user, report_id))


@router.post("/reports/{report_id}/accept", response_model=ReportOut)
def accept_report(report_id: str, db: Session = Depends(get_db), user: User = Depends(OfficerDep)):
    report = _get_scoped_report(db, user, report_id)
    if report.assigned_officer_id is not None:
        raise HTTPException(status_code=409, detail="Report is already assigned")
    report.assigned_officer_id = user.id
    if report.status == ReportStatus.NEW:
        report.status = ReportStatus.ASSIGNED
    from app.models import ReportAssignment, ReportStatusHistory

    db.add(ReportAssignment(report_id=report.id, officer_id=user.id, assigned_by_id=user.id))
    db.add(
        ReportStatusHistory(
            report_id=report.id,
            old_status=ReportStatus.NEW.value,
            new_status=report.status.value,
            changed_by_id=user.id,
            note="Accepted by officer",
        )
    )
    audit_service.audit(db, actor_id=user.id, action="report.accept", entity_type="report", entity_id=report.id)
    db.commit()
    db.refresh(report)
    return report_out(db, report)


@router.patch("/reports/{report_id}", response_model=ReportOut)
def update_report(
    report_id: str,
    payload: OfficerUpdateReport,
    db: Session = Depends(get_db),
    user: User = Depends(OfficerDep),
):
    report = _get_scoped_report(db, user, report_id)
    if not report_service.officer_can_update(db, user, report):
        raise HTTPException(status_code=403, detail="Only the assigned officer can update this report")

    if payload.status is not None and payload.status != report.status:
        audit_service.audit(
            db, actor_id=user.id, action="report.status_change", entity_type="report",
            entity_id=report.id, details={"from": report.status.value, "to": payload.status.value},
        )
        report_service.change_status(
            db, report, payload.status, changed_by=user,
            note=payload.note, resolution=payload.resolution,
        )
    elif payload.resolution is not None or payload.note:
        if payload.note:
            from app.models import InternalNote

            db.add(InternalNote(report_id=report.id, author_id=user.id, body=payload.note))
        if payload.resolution is not None:
            report.resolution = payload.resolution
        db.commit()
        db.refresh(report)
    return report_out(db, report)


@router.post("/reports/{report_id}/notes", response_model=NoteOut, status_code=status.HTTP_201_CREATED)
def add_note(
    report_id: str,
    payload: NoteCreate,
    db: Session = Depends(get_db),
    user: User = Depends(OfficerDep),
):
    report = _get_scoped_report(db, user, report_id)
    if not report_service.officer_can_update(db, user, report):
        raise HTTPException(status_code=403, detail="Only the assigned officer can add notes")
    from app.models import InternalNote

    note = InternalNote(report_id=report.id, author_id=user.id, body=payload.body)
    db.add(note)
    db.commit()
    db.refresh(note)
    return NoteOut(id=note.id, body=note.body, author_id=note.author_id, author_name=user.full_name, created_at=note.created_at)
