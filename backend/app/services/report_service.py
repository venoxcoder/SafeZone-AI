from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import (
    InternalNote,
    OfficerProfile,
    Priority,
    Report,
    ReportAssignment,
    ReportCategory,
    ReportStatus,
    ReportStatusHistory,
    User,
)
from app.services.classifier import classify


def next_report_number(db: Session) -> str:
    count = db.execute(select(func.count(Report.id))).scalar_one()
    return f"SZ-{count + 1:06d}"


def create_report(
    db: Session,
    *,
    citizen: User,
    category: ReportCategory,
    description: str,
    location_text: str | None,
    latitude: float | None,
    longitude: float | None,
    district_id: str | None,
    photo_urls: list[str],
    mahalla_id: str | None = None,
) -> Report:
    ai_category, ai_priority = classify(description)
    if mahalla_id and not district_id:
        from app.models import Mahalla

        m = db.get(Mahalla, mahalla_id)
        if m:
            district_id = m.district_id
    report = Report(
        report_number=next_report_number(db),
        category=category,
        ai_category=ai_category,
        ai_priority=ai_priority,
        description=description,
        location_text=location_text,
        latitude=latitude,
        longitude=longitude,
        photo_urls=photo_urls,
        district_id=district_id,
        mahalla_id=mahalla_id,
        citizen_id=citizen.id,
        status=ReportStatus.NEW,
        priority=ai_priority or Priority.MEDIUM,
    )
    db.add(report)
    db.flush()
    db.add(
        ReportStatusHistory(
            report_id=report.id,
            old_status=None,
            new_status=ReportStatus.NEW.value,
            changed_by_id=citizen.id,
            note="Report submitted",
        )
    )
    db.commit()
    db.refresh(report)
    return report


def get_officer_profile(db: Session, user: User) -> OfficerProfile | None:
    return db.execute(
        select(OfficerProfile).where(OfficerProfile.user_id == user.id)
    ).scalar_one_or_none()


def officer_can_view(db: Session, user: User, report: Report) -> bool:
    """Officer may view reports assigned to them, or unassigned reports in
    their own district (their claimable queue)."""
    profile = get_officer_profile(db, user)
    if report.assigned_officer_id == user.id:
        return True
    if report.assigned_officer_id is None and profile and profile.district_id and report.district_id == profile.district_id:
        return True
    return False


def officer_can_update(db: Session, user: User, report: Report) -> bool:
    """Only the assigned officer may change status/notes/resolution."""
    return report.assigned_officer_id == user.id


def change_status(
    db: Session,
    report: Report,
    new_status: ReportStatus,
    *,
    changed_by: User,
    note: str | None = None,
    resolution: str | None = None,
) -> Report:
    old = report.status
    report.status = new_status
    if note:
        db.add(InternalNote(report_id=report.id, author_id=changed_by.id, body=note))
    if resolution is not None:
        report.resolution = resolution
    if new_status == ReportStatus.RESOLVED:
        from datetime import datetime, timezone

        report.resolved_at = datetime.now(timezone.utc)
    db.add(
        ReportStatusHistory(
            report_id=report.id,
            old_status=old.value,
            new_status=new_status.value,
            changed_by_id=changed_by.id,
            note=note,
        )
    )
    db.commit()
    db.refresh(report)
    return report


def assign_report(db: Session, report: Report, officer: User, *, assigned_by: User | None) -> Report:
    old_status = report.status
    report.assigned_officer_id = officer.id
    if report.status == ReportStatus.NEW:
        report.status = ReportStatus.ASSIGNED
    db.add(
        ReportAssignment(report_id=report.id, officer_id=officer.id, assigned_by_id=assigned_by.id if assigned_by else None)
    )
    db.add(
        ReportStatusHistory(
            report_id=report.id,
            old_status=old_status.value,
            new_status=report.status.value,
            changed_by_id=assigned_by.id if assigned_by else None,
            note=f"Assigned to {officer.full_name}",
        )
    )
    db.commit()
    db.refresh(report)
    return report
