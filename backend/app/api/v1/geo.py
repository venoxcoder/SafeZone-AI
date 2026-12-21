"""National administrative boundaries + spatial lookup endpoints.

Serves the verified geoBoundaries dataset (see app/services/geo_data.py for
sources/licenses). All endpoints require authentication; responses contain
geographic names/ids only — no citizen data.
"""
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import JSONResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_db
from app.core.deps import get_current_user
from app.models import MapPoi, Report, ReportStatus, User
from app.schemas.admin import PoiOut
from app.services import geo_data
from app.services.serializers import public_report_out

router = APIRouter()


def _feature_collection(features: list[dict]) -> dict:
    return {"type": "FeatureCollection", "features": features}


@router.get("/boundaries")
def boundaries(_: User = Depends(get_current_user)):
    """Full admin dataset for the national map (regions + districts)."""
    return {
        "type": "FeatureCollectionSet",
        "regions": _feature_collection(geo_data.regions()),
        "districts": _feature_collection(geo_data.districts()),
        "source": "geoBoundaries (ODbL 1.0 / CC BY 3.0 IGO), OpenStreetMap + OCHA ROCCA",
    }


@router.get("/locate")
def locate(
    lat: float = Query(ge=-90, le=90),
    lon: float = Query(ge=-180, le=180),
    _: User = Depends(get_current_user),
):
    """Resolve GPS coordinates to region + district (mahalla lookup is separate
    via /mahallas/locate and requires verified mahalla boundaries)."""
    return {"lat": lat, "lon": lon, **geo_data.locate(lat, lon)}


@router.get("/district-reports")
def district_reports(
    feature_id: str = Query(min_length=1),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    """Public-safe report list inside one district polygon (by geoBoundaries
    shapeID). Citizens never receive citizen identity or internal fields —
    serializers already strip those for non-staff viewers."""
    feature = geo_data.find_district(feature_id) or geo_data.find_region(feature_id)
    if feature is None:
        raise HTTPException(status_code=404, detail="District not found")

    rows = (
        db.execute(
            select(Report)
            .where(Report.latitude.isnot(None), Report.longitude.isnot(None))
            .order_by(Report.created_at.desc())
            .limit(2000)
        )
        .scalars()
        .all()
    )
    inside = geo_data.reports_in_feature(rows, feature)
    return {
        "feature": geo_data._summary(feature, feature["properties"].get("shapeType", "ADM2")),
        "reports": [public_report_out(r) for r in inside[:200]],
        "total": len(inside),
    }


@router.get("/pois", response_model=list[PoiOut])
def list_pois(
    category: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    """Verified public facilities (hospitals, schools, police posts, …)
    managed by admins. Only active records are exposed."""
    qy = select(MapPoi).where(MapPoi.is_active == True).order_by(MapPoi.name)  # noqa: E712
    if category:
        qy = qy.where(MapPoi.category == category)
    return db.execute(qy.limit(2000)).scalars().all()
