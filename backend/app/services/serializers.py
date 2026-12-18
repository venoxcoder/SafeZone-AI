from sqlalchemy.orm import Session

from app.models import Report, User
from app.schemas.report import AssignmentOut, HistoryOut, NoteOut, ReportDetailOut, ReportOut


def _user_name(db: Session, user_id: str | None) -> str | None:
    if not user_id:
        return None
    user = db.get(User, user_id)
    return user.full_name if user else None


def report_out(db: Session, report: Report) -> ReportOut:
    district_name = report.district.name if report.district else None
    return ReportOut(
        id=report.id,
        report_number=report.report_number,
        category=report.category.value,
        ai_category=report.ai_category.value if report.ai_category else None,
        description=report.description,
        location_text=report.location_text,
        latitude=report.latitude,
        longitude=report.longitude,
        photo_urls=report.photo_urls or [],
        status=report.status.value,
        priority=report.priority.value,
        ai_priority=report.ai_priority.value if report.ai_priority else None,
        district_id=report.district_id,
        district_name=district_name,
        mahalla_id=report.mahalla_id,
        mahalla_name=report.mahalla.name if report.mahalla else None,
        citizen_id=report.citizen_id,
        citizen_name=_user_name(db, report.citizen_id),
        assigned_officer_id=report.assigned_officer_id,
        assigned_officer_name=_user_name(db, report.assigned_officer_id),
        resolution=report.resolution,
        created_at=report.created_at,
        updated_at=report.updated_at,
        resolved_at=report.resolved_at,
    )


def public_report_out(report: Report) -> dict:
    """Privacy-safe subset for the public map: no citizen identity, no
    description/resolution text, no photos, no staff fields."""
    return {
        "id": report.id,
        "report_number": report.report_number,
        "category": report.category.value,
        "ai_category": report.ai_category.value if report.ai_category else None,
        "status": report.status.value,
        "priority": report.priority.value,
        "ai_priority": report.ai_priority.value if report.ai_priority else None,
        "latitude": report.latitude,
        "longitude": report.longitude,
        "location_text": report.location_text,
        "district_name": report.district.name if report.district else None,
        "mahalla_name": report.mahalla.name if report.mahalla else None,
        "created_at": report.created_at.isoformat() if report.created_at else None,
    }


def report_detail_out(db: Session, report: Report) -> ReportDetailOut:
    base = report_out(db, report).model_dump()
    return ReportDetailOut(
        **base,
        notes=[
            NoteOut(
                id=n.id,
                body=n.body,
                author_id=n.author_id,
                author_name=_user_name(db, n.author_id),
                created_at=n.created_at,
            )
            for n in report.notes
        ],
        history=[
            HistoryOut(
                id=h.id,
                old_status=h.old_status,
                new_status=h.new_status,
                changed_by_id=h.changed_by_id,
                changed_by_name=_user_name(db, h.changed_by_id),
                note=h.note,
                created_at=h.created_at,
            )
            for h in report.status_history
        ],
        assignments=[
            AssignmentOut(
                id=a.id,
                officer_id=a.officer_id,
                officer_name=_user_name(db, a.officer_id),
                assigned_by_id=a.assigned_by_id,
                assigned_by_name=_user_name(db, a.assigned_by_id),
                created_at=a.created_at,
            )
            for a in report.assignments
        ],
    )
