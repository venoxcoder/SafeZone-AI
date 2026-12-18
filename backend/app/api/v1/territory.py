from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_db
from app.core.deps import require_role
from app.models import (
    AssessmentStatus,
    Mahalla,
    OfficerProfile,
    TerritoryAssessment,
    TerritoryColor,
    User,
)
from app.schemas.mahalla import (
    AiAssessmentOut,
    AssessmentCreate,
    MahallaBrief,
    OfficerAssessmentOut,
    TerritoryOut,
)
from app.services import ai_assessment, audit_service, report_service

router = APIRouter()
OfficerDep = require_role("OFFICER")


def _profile(db: Session, user: User) -> OfficerProfile:
    profile = report_service.get_officer_profile(db, user)
    if profile is None or profile.mahalla_id is None:
        raise HTTPException(status_code=403, detail="No territory assigned to this officer")
    return profile


def _brief(m: Mahalla) -> MahallaBrief:
    return MahallaBrief(
        id=m.id,
        name=m.name,
        district_id=m.district_id,
        district_name=m.district.name if m.district else None,
        region=m.region,
        official_color=m.official_color,
        has_boundary=bool(m.geometry),
    )


def _out(db: Session, a: TerritoryAssessment) -> OfficerAssessmentOut:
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


def _territory_out(db: Session, m: Mahalla) -> TerritoryOut:
    history = (
        db.execute(
            select(TerritoryAssessment)
            .where(TerritoryAssessment.mahalla_id == m.id)
            .order_by(TerritoryAssessment.created_at.desc())
        )
        .scalars()
        .all()
    )
    current = next((a for a in history if a.is_current), None)
    return TerritoryOut(
        mahalla=_brief(m),
        ai_assessment=AiAssessmentOut(**ai_assessment.compute_ai_assessment(db, m)),
        current_assessment=_out(db, current) if current else None,
        history=[_out(db, a) for a in history],
    )


@router.get("", response_model=TerritoryOut)
def my_territory(db: Session = Depends(get_db), user: User = Depends(OfficerDep)):
    profile = _profile(db, user)
    m = db.get(Mahalla, profile.mahalla_id)
    if m is None:
        raise HTTPException(status_code=404, detail="Assigned mahalla not found")
    return _territory_out(db, m)


@router.post("/assessments", response_model=OfficerAssessmentOut, status_code=201)
def submit_assessment(
    payload: AssessmentCreate,
    db: Session = Depends(get_db),
    user: User = Depends(OfficerDep),
):
    """Officer submits a new territory assessment for THEIR assigned mahalla.
    Previous assessments stay in history untouched (immutable log)."""
    profile = _profile(db, user)
    m = db.get(Mahalla, profile.mahalla_id)

    # new assessment becomes current; older rows keep their history
    db.execute(
        TerritoryAssessment.__table__.update()
        .where(TerritoryAssessment.mahalla_id == m.id)
        .values(is_current=False)
    )
    a = TerritoryAssessment(
        mahalla_id=m.id,
        officer_id=user.id,
        color=payload.color,
        explanation=payload.explanation,
        problems=payload.problems,
        photo_urls=payload.photo_urls,
        status=AssessmentStatus.PENDING,
        is_current=True,
    )
    db.add(a)
    audit_service.audit(
        db, actor_id=user.id, action="territory.assessment_submit",
        entity_type="mahalla", entity_id=m.id,
        details={"color": payload.color},
    )
    db.commit()
    db.refresh(a)
    return _out(db, a)
