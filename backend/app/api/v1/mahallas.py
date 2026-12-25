from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import JSONResponse
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import get_db
from app.core.deps import get_current_user
from app.models import (
    AssessmentStatus,
    Mahalla,
    MahallaContact,
    PreventionInspector,
    Report,
    ReportStatus,
    TerritoryAssessment,
    User,
    VerificationStatus,
)
from app.schemas.mahalla import (
    AiAssessmentOut,
    InspectorBrief,
    LocateOut,
    MahallaBrief,
    MahallaContactOut,
    MahallaDetailOut,
    MahallaListOut,
    OfficerAssessmentOut,
)
from app.services import ai_assessment
from app.services.geo import point_in_geometry_fast
from app.services.serializers import report_out

router = APIRouter()


def _public_inspectors(m: Mahalla) -> list[PreventionInspector]:
    """Only VERIFIED inspectors are shown publicly — unverified assignments
    must not leak to citizens before admin approval."""
    return [i for i in m.inspectors if i.status == VerificationStatus.VERIFIED]


def _brief(db: Session, m: Mahalla) -> MahallaBrief:
    return MahallaBrief(
        id=m.id,
        name=m.name,
        district_id=m.district_id,
        district_name=m.district.name if m.district else None,
        region=m.region,
        official_color=m.official_color,
        has_boundary=bool(m.geometry),
        status=m.status.value,
        has_inspector=bool(_public_inspectors(m)),
    )


def _current_assessment(db: Session, mahalla_id: str) -> TerritoryAssessment | None:
    return db.execute(
        select(TerritoryAssessment)
        .where(TerritoryAssessment.mahalla_id == mahalla_id, TerritoryAssessment.is_current.is_(True))
        .order_by(TerritoryAssessment.created_at.desc())
        .limit(1)
    ).scalar_one_or_none()


def _assessment_out(db: Session, a: TerritoryAssessment) -> OfficerAssessmentOut:
    return OfficerAssessmentOut(
        id=a.id,
        mahalla_id=a.mahalla_id,
        officer_id=a.officer_id,
        officer_name=a.officer.full_name if a.officer else None,
        color=a.color,
        explanation=a.explanation,
        problems=a.problems or [],
        photo_urls=a.photo_urls or [],
        status=a.status.value,
        is_current=a.is_current,
        created_at=a.created_at,
    )


@router.get("", response_model=MahallaListOut)
def list_mahallas(
    district_id: Optional[str] = None,
    q: Optional[str] = None,
    has_inspector: Optional[bool] = Query(default=None),
    status_filter: Optional[str] = Query(default=None, alias="status"),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    qy = select(Mahalla).where(Mahalla.is_active == True)  # noqa: E712
    if district_id:
        qy = qy.where(Mahalla.district_id == district_id)
    if q:
        qy = qy.where(Mahalla.name.ilike(f"%{q}%"))
    if status_filter:
        try:
            qy = qy.where(Mahalla.status == VerificationStatus(status_filter))
        except ValueError:
            raise HTTPException(status_code=422, detail="Invalid status")
    rows = db.execute(qy.order_by(Mahalla.name)).scalars().all()
    items = [_brief(db, m) for m in rows]
    if has_inspector is not None:
        items = [i for i in items if i.has_inspector == has_inspector]
    return MahallaListOut(items=items, total=len(items))


@router.get("/geojson")
def mahalla_geojson(db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    """GeoJSON FeatureCollection for the map. Properties carry all three
    assessment layers so the client can switch layers without refetching."""
    rows = db.execute(select(Mahalla).where(Mahalla.geometry.isnot(None), Mahalla.is_active == True)).scalars().all()  # noqa: E712
    features = []
    for m in rows:
        ai = ai_assessment.compute_ai_assessment(db, m)
        cur = _current_assessment(db, m.id)
        insp = _public_inspectors(m)
        features.append(
            {
                "type": "Feature",
                "geometry": m.geometry,
                "properties": {
                    "id": m.id,
                    "name": m.name,
                    "district": m.district.name if m.district else None,
                    "official_color": m.official_color,
                    "ai_color": ai["color"],
                    "ai_score": ai["score"],
                    "officer_color": cur.color if cur else None,
                    "assessment_status": cur.status.value if cur else None,
                    "status": m.status.value,
                    "has_inspector": bool(insp),
                    "inspector_name": insp[0].full_name if insp else None,
                    "inspector_phone": insp[0].official_work_phone if insp else None,
                    "last_verified_at": m.last_verified_at.isoformat() if m.last_verified_at else None,
                },
            }
        )
    return JSONResponse({"type": "FeatureCollection", "features": features})


@router.get("/locate", response_model=LocateOut)
def locate_mahalla(
    lat: float = Query(ge=-90, le=90),
    lon: float = Query(ge=-180, le=180),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    mahallas = db.execute(select(Mahalla)).scalars().all()
    boundaries_available = any(m.geometry for m in mahallas)
    hit = next((m for m in mahallas if point_in_geometry_fast(lat, lon, m.geometry)), None)
    if hit is not None:
        return LocateOut(lat=lat, lon=lon, mahalla=_brief(db, hit), reason="matched", boundaries_available=boundaries_available)
    reason = "no_boundary_data" if not boundaries_available else "outside_known_mahallas"
    return LocateOut(lat=lat, lon=lon, mahalla=None, reason=reason, boundaries_available=boundaries_available)


@router.get("/{mahalla_id}", response_model=MahallaDetailOut)
def mahalla_detail(mahalla_id: str, db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    m = db.get(Mahalla, mahalla_id)
    if m is None:
        raise HTTPException(status_code=404, detail="Mahalla not found")

    unresolved = (
        db.execute(
            select(Report)
            .where(Report.mahalla_id == m.id, Report.status.notin_([ReportStatus.RESOLVED, ReportStatus.CLOSED]))
            .order_by(Report.created_at.desc())
            .limit(10)
        )
        .scalars()
        .all()
    )
    cur = _current_assessment(db, m.id)
    # territory officer = officer profile whose mahalla_id == m.id
    from app.models import OfficerProfile

    officer_user = db.execute(
        select(User)
        .join(OfficerProfile, OfficerProfile.user_id == User.id)
        .where(OfficerProfile.mahalla_id == m.id)
        .limit(1)
    ).scalar_one_or_none()

    return MahallaDetailOut(
        id=m.id,
        name=m.name,
        district_id=m.district_id,
        district_name=m.district.name if m.district else None,
        region=m.region,
        latitude=m.latitude,
        longitude=m.longitude,
        official_address=m.official_address,
        chairman_name=m.chairman_name,
        official_phone=m.official_phone,
        official_email=m.official_email,
        working_hours=m.working_hours,
        public_services=m.public_services or [],
        official_color=m.official_color,
        official_note=m.official_note,
        status=m.status.value,
        last_verified_at=m.last_verified_at,
        information_source=m.information_source,
        is_active=m.is_active,
        has_boundary=bool(m.geometry),
        geometry=m.geometry,
        ai_assessment=AiAssessmentOut(**ai_assessment.compute_ai_assessment(db, m)),
        current_assessment=_assessment_out(db, cur) if cur else None,
        contacts=[MahallaContactOut.model_validate(c) for c in m.contacts if c.is_verified],
        inspectors=[
            InspectorBrief(
                id=i.id, full_name=i.full_name, position=i.position,
                photo_url=i.photo_url, official_work_phone=i.official_work_phone,
                official_work_email=i.official_work_email, office_address=i.office_address,
                reception_schedule=i.reception_schedule, status=i.status.value,
            )
            for i in _public_inspectors(m)
        ],
        unresolved_reports=[report_out(db, r).model_dump() for r in unresolved],
        territory_officer_id=officer_user.id if officer_user else None,
        territory_officer_name=officer_user.full_name if officer_user else None,
    )
