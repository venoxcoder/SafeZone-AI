from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_db
from app.core.deps import get_current_user
from app.models import Mahalla, Report, ReportStatus, User
from app.schemas.auth import UserOut
from app.schemas.mahalla import HomeMahallaUpdate
from app.services import ai_assessment
from app.services.geo import point_in_geometry_fast
from app.services.serializers import report_out

router = APIRouter()


@router.put("/me/home-mahalla", response_model=UserOut)
def set_home_mahalla(
    payload: HomeMahallaUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Citizen-selected HOME mahalla. Stored on the profile, never inferred
    from GPS and never changed by location updates."""
    if payload.mahalla_id:
        mahalla = db.get(Mahalla, payload.mahalla_id)
        if mahalla is None:
            raise HTTPException(status_code=404, detail="Mahalla not found")
    current_user.home_mahalla_id = payload.mahalla_id
    db.commit()
    db.refresh(current_user)
    return current_user


@router.get("/me/location-context")
def location_context(
    lat: float,
    lon: float,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Resolve CURRENT mahalla from GPS coords vs the saved HOME mahalla.

    Returns the detected mahalla (if boundaries exist), the home mahalla,
    and unresolved infrastructure reports near the current mahalla.
    """
    mahallas = db.execute(select(Mahalla)).scalars().all()
    boundaries_available = any(m.geometry for m in mahallas)

    current: Mahalla | None = None
    for m in mahallas:
        if point_in_geometry_fast(lat, lon, m.geometry):
            current = m
            break

    home = db.get(Mahalla, current_user.home_mahalla_id) if current_user.home_mahalla_id else None

    def brief(m: Mahalla | None):
        if m is None:
            return None
        return {
            "id": m.id,
            "name": m.name,
            "district_id": m.district_id,
            "district_name": m.district.name if m.district else None,
            "region": m.region,
            "official_color": m.official_color,
        }

    reports = []
    if current is not None:
        rows = (
            db.execute(
                select(Report)
                .where(
                    Report.mahalla_id == current.id,
                    Report.status.notin_([ReportStatus.RESOLVED, ReportStatus.CLOSED]),
                )
                .order_by(Report.created_at.desc())
                .limit(10)
            )
            .scalars()
            .all()
        )
        reports = [report_out(db, r).model_dump() for r in rows]

    return {
        "lat": lat,
        "lon": lon,
        "current_mahalla": brief(current),
        "current_ai_assessment": ai_assessment.compute_ai_assessment(db, current) if current else None,
        "home_mahalla": brief(home),
        "is_home_mahalla": bool(current and home and current.id == home.id),
        "boundaries_available": boundaries_available,
        "unresolved_reports": reports,
    }
