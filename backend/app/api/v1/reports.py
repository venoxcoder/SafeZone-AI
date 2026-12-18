import os
import uuid
from typing import Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.api.deps import get_db
from app.core.config import settings
from app.core.deps import get_current_user, require_role
from app.models import District, Report, ReportCategory, ReportStatus, User
from app.schemas.admin import DistrictOut
from app.schemas.report import ReportCreateJSON, ReportDetailOut, ReportOut
from app.services import report_service
from app.services.serializers import report_detail_out, report_out

router = APIRouter()

ALLOWED_EXT = {".jpg", ".jpeg", ".png", ".webp"}
MAX_PHOTO_BYTES = 8 * 1024 * 1024


def _save_photo(file: UploadFile) -> str:
    ext = os.path.splitext(file.filename or "")[1].lower()
    if ext not in ALLOWED_EXT:
        raise HTTPException(status_code=400, detail=f"Unsupported file type: {ext}")
    os.makedirs(settings.upload_dir, exist_ok=True)
    name = f"{uuid.uuid4().hex}{ext}"
    path = os.path.join(settings.upload_dir, name)
    size = 0
    with open(path, "wb") as out:
        while chunk := file.file.read(1024 * 1024):
            size += len(chunk)
            if size > MAX_PHOTO_BYTES:
                out.close()
                os.remove(path)
                raise HTTPException(status_code=400, detail="Photo exceeds 8 MB limit")
            out.write(chunk)
    return f"/uploads/{name}"


@router.post("/reports", response_model=ReportOut, status_code=status.HTTP_201_CREATED)
async def create_report(
    description: str = Form(..., min_length=10, max_length=5000),
    category: ReportCategory = Form(ReportCategory.OTHER),
    location_text: Optional[str] = Form(default=None, max_length=500),
    latitude: Optional[float] = Form(default=None, ge=-90, le=90),
    longitude: Optional[float] = Form(default=None, ge=-180, le=180),
    district_id: Optional[str] = Form(default=None),
    mahalla_id: Optional[str] = Form(default=None),
    photos: list[UploadFile] = File(default=[]),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("CITIZEN", "OFFICER", "ADMIN")),
):
    photo_urls = [_save_photo(p) for p in photos[:5]]
    report = report_service.create_report(
        db,
        citizen=current_user,
        category=category,
        description=description,
        location_text=location_text,
        latitude=latitude,
        longitude=longitude,
        district_id=district_id,
        mahalla_id=mahalla_id,
        photo_urls=photo_urls,
    )
    return report_out(db, report)


@router.post("/reports/json", response_model=ReportOut, status_code=status.HTTP_201_CREATED)
def create_report_json(
    payload: ReportCreateJSON,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("CITIZEN", "OFFICER", "ADMIN")),
):
    report = report_service.create_report(
        db,
        citizen=current_user,
        category=payload.category,
        description=payload.description,
        location_text=payload.location_text,
        latitude=payload.latitude,
        longitude=payload.longitude,
        district_id=payload.district_id,
        mahalla_id=payload.mahalla_id,
        photo_urls=[],
    )
    return report_out(db, report)


@router.get("/reports/mine", response_model=list[ReportOut])
def my_reports(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    reports = db.execute(
        select(Report).where(Report.citizen_id == current_user.id).order_by(Report.created_at.desc())
    ).scalars().all()
    return [report_out(db, r) for r in reports]


@router.get("/reports/markers")
def report_markers(
    category: Optional[ReportCategory] = None,
    status: Optional[ReportStatus] = None,
    district_id: Optional[str] = None,
    mahalla_id: Optional[str] = None,
    limit: int = Query(default=500, ge=1, le=2000),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    """Map markers: public-safe fields only (no citizen identity/description).
    Full details remain behind RBAC-protected /reports/{id}."""
    from app.services.serializers import public_report_out

    qy = (
        select(Report)
        .where(Report.latitude.isnot(None), Report.longitude.isnot(None))
        .order_by(Report.created_at.desc())
        .limit(limit)
    )
    if category:
        qy = qy.where(Report.category == category)
    if status:
        qy = qy.where(Report.status == status)
    if district_id:
        qy = qy.where(Report.district_id == district_id)
    if mahalla_id:
        qy = qy.where(Report.mahalla_id == mahalla_id)
    rows = db.execute(qy).scalars().all()
    return {"items": [public_report_out(r) for r in rows], "total": len(rows)}


def _get_report_or_404(db: Session, report_id: str) -> Report:
    report = db.get(Report, report_id)
    if report is None:
        # also allow lookup by report_number
        report = db.execute(select(Report).where(Report.report_number == report_id)).scalar_one_or_none()
    if report is None:
        raise HTTPException(status_code=404, detail="Report not found")
    return report


@router.get("/districts", response_model=list[DistrictOut])
def list_districts_public(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """Any authenticated user may list districts (needed for report forms)."""
    return db.execute(select(District).order_by(District.name)).scalars().all()


@router.get("/reports/{report_id}", response_model=ReportDetailOut)
def get_report(
    report_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    report = _get_report_or_404(db, report_id)
    detail = report_detail_out(db, report)
    if current_user.role.value == "CITIZEN":
        if report.citizen_id != current_user.id:
            raise HTTPException(status_code=403, detail="Not your report")
        # Internal notes are staff-only — never expose them to citizens.
        detail.notes = []
        detail.assignments = []
    elif current_user.role.value == "OFFICER" and not report_service.officer_can_view(db, current_user, report):
        raise HTTPException(status_code=403, detail="Report not in your district or not assigned to you")
    return detail
