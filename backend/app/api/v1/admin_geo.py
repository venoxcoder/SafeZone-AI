from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import get_db
from app.core.deps import require_role
from app.models import (
    AssessmentStatus,
    ContactKind,
    Mahalla,
    MahallaContact,
    OfficerProfile,
    PreventionInspector,
    TerritoryAssessment,
    User,
    VerificationStatus,
)
from app.models import District, MapPoi
from app.schemas.admin import PoiCreate, PoiOut, PoiUpdate
from app.schemas.mahalla import (
    AssessmentReject,
    InspectorBrief,
    MahallaContactIn,
    MahallaContactOut,
    MahallaContactUpdate,
    MahallaCreate,
    MahallaStatusUpdate,
    MahallaUpdate,
    PreventionInspectorIn,
    PreventionInspectorOut,
    PreventionInspectorUpdate,
)
from app.services import ai_assessment, audit_service

router = APIRouter()
AdminDep = require_role("ADMIN")


def _assessment_dict(db: Session, a: TerritoryAssessment) -> dict:
    return {
        "id": a.id,
        "mahalla_id": a.mahalla_id,
        "officer_id": a.officer_id,
        "officer_name": a.officer.full_name if a.officer else None,
        "color": a.color,
        "explanation": a.explanation,
        "problems": a.problems or [],
        "photo_urls": a.photo_urls or [],
        "status": a.status.value,
        "is_current": a.is_current,
        "created_at": a.created_at.isoformat() if a.created_at else None,
    }


def _mahalla_admin_dict(db: Session, m: Mahalla) -> dict:
    ai = ai_assessment.compute_ai_assessment(db, m)
    cur = db.execute(
        select(TerritoryAssessment)
        .where(TerritoryAssessment.mahalla_id == m.id, TerritoryAssessment.is_current.is_(True))
        .order_by(TerritoryAssessment.created_at.desc())
        .limit(1)
    ).scalar_one_or_none()
    officer = db.execute(
        select(User)
        .join(OfficerProfile, OfficerProfile.user_id == User.id)
        .where(OfficerProfile.mahalla_id == m.id)
        .limit(1)
    ).scalar_one_or_none()
    contacts_count = db.execute(
        select(func.count(MahallaContact.id)).where(MahallaContact.mahalla_id == m.id)
    ).scalar_one()
    inspectors_count = len(m.inspectors)
    officer_color = cur.color if cur else None
    return {
        "id": m.id,
        "name": m.name,
        "district_id": m.district_id,
        "district_name": m.district.name if m.district else None,
        "region": m.region,
        "has_boundary": bool(m.geometry),
        "latitude": m.latitude,
        "longitude": m.longitude,
        "official_address": m.official_address,
        "chairman_name": m.chairman_name,
        "official_phone": m.official_phone,
        "official_email": m.official_email,
        "working_hours": m.working_hours,
        "public_services": m.public_services or [],
        "official_color": m.official_color,
        "official_note": m.official_note,
        "status": m.status.value,
        "last_verified_at": m.last_verified_at.isoformat() if m.last_verified_at else None,
        "information_source": m.information_source,
        "is_active": m.is_active,
        "inspectors_count": inspectors_count,
        "ai_color": ai["color"],
        "ai_score": ai["score"],
        "officer_color": officer_color,
        "assessment_status": cur.status.value if cur else None,
        "has_discrepancy": bool(officer_color and officer_color != ai["color"]),
        "territory_officer_id": officer.id if officer else None,
        "territory_officer_name": officer.full_name if officer else None,
        "contacts_count": contacts_count,
    }


# ---------- Mahallas ----------

@router.get("/mahallas")
def list_mahallas_admin(
    district_id: Optional[str] = None,
    q: Optional[str] = None,
    db: Session = Depends(get_db),
    _: User = Depends(AdminDep),
):
    qy = select(Mahalla)
    if district_id:
        qy = qy.where(Mahalla.district_id == district_id)
    if q:
        qy = qy.where(Mahalla.name.ilike(f"%{q}%"))
    rows = db.execute(qy.order_by(Mahalla.name)).scalars().all()
    return [_mahalla_admin_dict(db, m) for m in rows]


@router.post("/mahallas", status_code=201)
def create_mahalla(payload: MahallaCreate, db: Session = Depends(get_db), admin: User = Depends(AdminDep)):
    if db.get(District, payload.district_id) is None:
        raise HTTPException(status_code=404, detail="District not found")
    m = Mahalla(**payload.model_dump())
    db.add(m)
    audit_service.audit(db, actor_id=admin.id, action="mahalla.create", entity_type="mahalla", entity_id=None, details={"name": payload.name})
    db.commit()
    db.refresh(m)
    return _mahalla_admin_dict(db, m)


@router.get("/mahallas/{mahalla_id}")
def get_mahalla_admin(mahalla_id: str, db: Session = Depends(get_db), _: User = Depends(AdminDep)):
    m = db.get(Mahalla, mahalla_id)
    if m is None:
        raise HTTPException(status_code=404, detail="Mahalla not found")
    data = _mahalla_admin_dict(db, m)
    data["geometry"] = m.geometry
    data["contacts"] = [
        MahallaContactOut.model_validate(c).model_dump() for c in m.contacts
    ]
    data["assessments"] = [
        _assessment_dict(db, a)
        for a in db.execute(
            select(TerritoryAssessment)
            .where(TerritoryAssessment.mahalla_id == m.id)
            .order_by(TerritoryAssessment.created_at.desc())
        ).scalars().all()
    ]
    data["inspectors"] = [
        InspectorBrief(
            id=i.id, full_name=i.full_name, position=i.position, photo_url=i.photo_url,
            official_work_phone=i.official_work_phone, official_work_email=i.official_work_email,
            office_address=i.office_address, reception_schedule=i.reception_schedule,
            status=i.status.value,
        ).model_dump()
        for i in m.inspectors
    ]
    return data


@router.patch("/mahallas/{mahalla_id}")
def update_mahalla(mahalla_id: str, payload: MahallaUpdate, db: Session = Depends(get_db), admin: User = Depends(AdminDep)):
    m = db.get(Mahalla, mahalla_id)
    if m is None:
        raise HTTPException(status_code=404, detail="Mahalla not found")
    data = payload.model_dump(exclude_unset=True)
    new_status = data.get("status")
    for k, v in data.items():
        setattr(m, k, v)
    # verification bookkeeping: stamp last_verified_at on VERIFIED transitions
    if new_status == VerificationStatus.VERIFIED:
        from datetime import datetime, timezone
        m.last_verified_at = datetime.now(timezone.utc)
    audit_service.audit(db, actor_id=admin.id, action="mahalla.update", entity_type="mahalla", entity_id=m.id, details=data)
    db.commit()
    db.refresh(m)
    return _mahalla_admin_dict(db, m)


# ---------- Contacts (verified directory — admin-managed only) ----------

@router.post("/mahallas/{mahalla_id}/contacts", response_model=MahallaContactOut, status_code=201)
def add_contact(mahalla_id: str, payload: MahallaContactIn, db: Session = Depends(get_db), admin: User = Depends(AdminDep)):
    if db.get(Mahalla, mahalla_id) is None:
        raise HTTPException(status_code=404, detail="Mahalla not found")
    try:
        kind = ContactKind(payload.kind)
    except ValueError:
        raise HTTPException(status_code=422, detail=f"Invalid contact kind: {payload.kind}")
    c = MahallaContact(mahalla_id=mahalla_id, kind=kind, **payload.model_dump(exclude={"kind"}))
    db.add(c)
    audit_service.audit(db, actor_id=admin.id, action="mahalla.contact_add", entity_type="mahalla", entity_id=mahalla_id, details={"name": payload.name})
    db.commit()
    db.refresh(c)
    return c


@router.patch("/contacts/{contact_id}", response_model=MahallaContactOut)
def update_contact(contact_id: str, payload: MahallaContactUpdate, db: Session = Depends(get_db), admin: User = Depends(AdminDep)):
    c = db.get(MahallaContact, contact_id)
    if c is None:
        raise HTTPException(status_code=404, detail="Contact not found")
    data = payload.model_dump(exclude_unset=True)
    if "kind" in data:
        try:
            data["kind"] = ContactKind(data["kind"])
        except ValueError:
            raise HTTPException(status_code=422, detail=f"Invalid contact kind: {data['kind']}")
    for k, v in data.items():
        setattr(c, k, v)
    audit_service.audit(db, actor_id=admin.id, action="mahalla.contact_update", entity_type="mahalla_contact", entity_id=c.id)
    db.commit()
    db.refresh(c)
    return c


@router.delete("/contacts/{contact_id}", status_code=204)
def delete_contact(contact_id: str, db: Session = Depends(get_db), admin: User = Depends(AdminDep)):
    c = db.get(MahallaContact, contact_id)
    if c is None:
        raise HTTPException(status_code=404, detail="Contact not found")
    audit_service.audit(db, actor_id=admin.id, action="mahalla.contact_delete", entity_type="mahalla_contact", entity_id=c.id)
    db.delete(c)
    db.commit()


# ---------- Territory assignment ----------

class TerritoryAssign(BaseModel):
    mahalla_id: Optional[str] = None


@router.post("/officers/{user_id}/territory")
def assign_territory(user_id: str, payload: TerritoryAssign, db: Session = Depends(get_db), admin: User = Depends(AdminDep)):
    profile = db.execute(select(OfficerProfile).where(OfficerProfile.user_id == user_id)).scalar_one_or_none()
    if profile is None:
        raise HTTPException(status_code=404, detail="Officer profile not found")
    if payload.mahalla_id and db.get(Mahalla, payload.mahalla_id) is None:
        raise HTTPException(status_code=404, detail="Mahalla not found")
    profile.mahalla_id = payload.mahalla_id
    audit_service.audit(
        db, actor_id=admin.id, action="territory.assign", entity_type="officer",
        entity_id=user_id, details={"mahalla_id": payload.mahalla_id},
    )
    db.commit()
    return {"user_id": user_id, "mahalla_id": payload.mahalla_id}


# ---------- Assessments review ----------

@router.get("/assessments")
def list_assessments(
    mahalla_id: Optional[str] = None,
    status_filter: Optional[str] = Query(default=None, alias="status"),
    db: Session = Depends(get_db),
    _: User = Depends(AdminDep),
):
    qy = select(TerritoryAssessment)
    if mahalla_id:
        qy = qy.where(TerritoryAssessment.mahalla_id == mahalla_id)
    if status_filter:
        try:
            qy = qy.where(TerritoryAssessment.status == AssessmentStatus(status_filter))
        except ValueError:
            raise HTTPException(status_code=422, detail="Invalid status")
    rows = db.execute(qy.order_by(TerritoryAssessment.created_at.desc()).limit(500)).scalars().all()
    return [_assessment_dict(db, a) for a in rows]


def _get_assessment(db: Session, assessment_id: str) -> TerritoryAssessment:
    a = db.get(TerritoryAssessment, assessment_id)
    if a is None:
        raise HTTPException(status_code=404, detail="Assessment not found")
    return a


@router.post("/assessments/{assessment_id}/verify")
def verify_assessment(assessment_id: str, db: Session = Depends(get_db), admin: User = Depends(AdminDep)):
    a = _get_assessment(db, assessment_id)
    if a.status == AssessmentStatus.REJECTED:
        raise HTTPException(status_code=409, detail="Cannot verify a rejected assessment")
    a.status = AssessmentStatus.VERIFIED
    audit_service.audit(db, actor_id=admin.id, action="territory.assessment_verify", entity_type="mahalla", entity_id=a.mahalla_id, details={"assessment_id": a.id})
    db.commit()
    return _assessment_dict(db, a)


@router.post("/assessments/{assessment_id}/reject")
def reject_assessment(assessment_id: str, payload: AssessmentReject, db: Session = Depends(get_db), admin: User = Depends(AdminDep)):
    a = _get_assessment(db, assessment_id)
    a.status = AssessmentStatus.REJECTED
    audit_service.audit(
        db, actor_id=admin.id, action="territory.assessment_reject", entity_type="mahalla",
        entity_id=a.mahalla_id, details={"assessment_id": a.id, "reason": payload.reason},
    )
    # if the rejected assessment was current, promote the latest remaining
    if a.is_current:
        nxt = db.execute(
            select(TerritoryAssessment)
            .where(
                TerritoryAssessment.mahalla_id == a.mahalla_id,
                TerritoryAssessment.id != a.id,
                TerritoryAssessment.status != AssessmentStatus.REJECTED,
            )
            .order_by(TerritoryAssessment.created_at.desc())
            .limit(1)
        ).scalar_one_or_none()
        for row in db.execute(
            select(TerritoryAssessment).where(TerritoryAssessment.mahalla_id == a.mahalla_id)
        ).scalars().all():
            row.is_current = nxt is not None and row.id == nxt.id
        a.is_current = False
    db.commit()
    return _assessment_dict(db, a)


@router.post("/assessments/{assessment_id}/restore")
def restore_assessment(assessment_id: str, db: Session = Depends(get_db), admin: User = Depends(AdminDep)):
    """Restore a previous assessment as the current one (no history deleted)."""
    a = _get_assessment(db, assessment_id)
    if a.status == AssessmentStatus.REJECTED:
        raise HTTPException(status_code=409, detail="Cannot restore a rejected assessment")
    for row in db.execute(
        select(TerritoryAssessment).where(TerritoryAssessment.mahalla_id == a.mahalla_id)
    ).scalars().all():
        row.is_current = row.id == a.id
    audit_service.audit(db, actor_id=admin.id, action="territory.assessment_restore", entity_type="mahalla", entity_id=a.mahalla_id, details={"assessment_id": a.id})
    db.commit()
    return _assessment_dict(db, a)


@router.get("/discrepancies")
def assessment_discrepancies(db: Session = Depends(get_db), _: User = Depends(AdminDep)):
    """Mahallas where AI assessment and current officer assessment disagree."""
    out = []
    for m in db.execute(select(Mahalla)).scalars().all():
        ai = ai_assessment.compute_ai_assessment(db, m)
        cur = db.execute(
            select(TerritoryAssessment)
            .where(TerritoryAssessment.mahalla_id == m.id, TerritoryAssessment.is_current.is_(True))
            .order_by(TerritoryAssessment.created_at.desc())
            .limit(1)
        ).scalar_one_or_none()
        if cur and cur.color != ai["color"]:
            out.append({
                "mahalla_id": m.id,
                "mahalla_name": m.name,
                "district_name": m.district.name if m.district else None,
                "ai_color": ai["color"],
                "ai_score": ai["score"],
                "officer_color": cur.color,
                "assessment_id": cur.id,
                "officer_name": cur.officer.full_name if cur.officer else None,
                "created_at": cur.created_at.isoformat() if cur.created_at else None,
            })
    return out


# ---------- map POIs (public facilities / community objects) ----------


def _poi_or_404(db: Session, poi_id: str) -> MapPoi:
    poi = db.get(MapPoi, poi_id)
    if poi is None:
        raise HTTPException(status_code=404, detail="POI not found")
    return poi


@router.get("/pois", response_model=list[PoiOut])
def admin_list_pois(
    category: Optional[str] = Query(default=None),
    include_inactive: bool = Query(default=False),
    db: Session = Depends(get_db),
    _: User = Depends(AdminDep),
):
    qy = select(MapPoi).order_by(MapPoi.name)
    if category:
        qy = qy.where(MapPoi.category == category)
    if not include_inactive:
        qy = qy.where(MapPoi.is_active == True)  # noqa: E712
    return db.execute(qy.limit(5000)).scalars().all()


@router.post("/pois", response_model=PoiOut, status_code=201)
def admin_create_poi(
    payload: PoiCreate,
    db: Session = Depends(get_db),
    admin: User = Depends(AdminDep),
):
    poi = MapPoi(**payload.model_dump())
    db.add(poi)
    db.flush()
    audit_service.audit(db, actor_id=admin.id, action="poi.create", entity_type="map_poi", entity_id=poi.id,
                        details={"name": poi.name, "category": poi.category})
    db.commit()
    db.refresh(poi)
    return poi


@router.patch("/pois/{poi_id}", response_model=PoiOut)
def admin_update_poi(
    poi_id: str,
    payload: PoiUpdate,
    db: Session = Depends(get_db),
    admin: User = Depends(AdminDep),
):
    poi = _poi_or_404(db, poi_id)
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(poi, field, value)
    audit_service.audit(db, actor_id=admin.id, action="poi.update", entity_type="map_poi", entity_id=poi.id,
                        details={"fields": sorted(payload.model_dump(exclude_unset=True).keys())})
    db.commit()
    db.refresh(poi)
    return poi


@router.delete("/pois/{poi_id}", status_code=204)
def admin_delete_poi(
    poi_id: str,
    db: Session = Depends(get_db),
    admin: User = Depends(AdminDep),
):
    poi = _poi_or_404(db, poi_id)
    audit_service.audit(db, actor_id=admin.id, action="poi.delete", entity_type="map_poi", entity_id=poi.id,
                        details={"name": poi.name})
    db.delete(poi)
    db.commit()


# ---------- Mahalla verification status ----------

@router.post("/mahallas/{mahalla_id}/status")
def set_mahalla_status(
    mahalla_id: str,
    payload: MahallaStatusUpdate,
    db: Session = Depends(get_db),
    admin: User = Depends(AdminDep),
):
    """Explicit verification transition. VERIFIED stamps last_verified_at;
    every transition is written to the audit log."""
    m = db.get(Mahalla, mahalla_id)
    if m is None:
        raise HTTPException(status_code=404, detail="Mahalla not found")
    from datetime import datetime, timezone
    old = m.status
    m.status = payload.status
    if payload.information_source is not None:
        m.information_source = payload.information_source
    if payload.status == VerificationStatus.VERIFIED:
        m.last_verified_at = datetime.now(timezone.utc)
    audit_service.audit(
        db, actor_id=admin.id, action="mahalla.status",
        entity_type="mahalla", entity_id=m.id,
        details={"from": old.value, "to": payload.status.value},
    )
    db.commit()
    db.refresh(m)
    return _mahalla_admin_dict(db, m)


# ---------- GeoJSON import ----------

class GeoJsonImport(BaseModel):
    data: dict  # FeatureCollection or bare Feature
    district_id: Optional[str] = None  # fallback district for features without one


@router.post("/mahallas/import-geojson")
def import_mahalla_geojson(
    payload: GeoJsonImport,
    db: Session = Depends(get_db),
    admin: User = Depends(AdminDep),
):
    """Bulk-import mahalla boundaries from a GeoJSON FeatureCollection.

    Matching is by feature.properties.name (case-insensitive) against existing
    mahallas; unmatched features are created only when `district_id` (or a
    per-feature district name resolvable to a District) is provided.
    Imported rows start as UNVERIFIED — never auto-published.
    """
    data = payload.data or {}
    features = data.get("features") if data.get("type") == "FeatureCollection" else [data]
    features = [f for f in (features or []) if f.get("type") == "Feature" and f.get("geometry")]
    if not features:
        raise HTTPException(status_code=422, detail="No GeoJSON features found")

    districts = {d.name.lower(): d for d in db.execute(select(District)).scalars().all()}
    created, updated, skipped = 0, 0, []
    for f in features:
        props = f.get("properties") or {}
        name = str(props.get("name") or props.get("NAME") or props.get("shapeName") or "").strip()
        if not name:
            skipped.append({"reason": "missing name"})
            continue
        geom = f.get("geometry")
        if geom.get("type") not in ("Polygon", "MultiPolygon"):
            skipped.append({"name": name, "reason": "unsupported geometry"})
            continue
        district = None
        dname = props.get("district") or props.get("DISTRICT") or props.get("region")
        if dname and str(dname).lower() in districts:
            district = districts[str(dname).lower()]
        elif payload.district_id:
            district = db.get(District, payload.district_id)
        existing = db.execute(select(Mahalla).where(Mahalla.name.ilike(name))).scalar_one_or_none()
        if existing:
            if not existing.geometry:
                existing.geometry = geom
            if existing.status == VerificationStatus.UNVERIFIED:
                existing.status = VerificationStatus.PENDING_REVIEW
            updated += 1
        else:
            if district is None:
                skipped.append({"name": name, "reason": "no district match"})
                continue
            db.add(Mahalla(
                name=name, district_id=district.id, region=district.name,
                geometry=geom, status=VerificationStatus.PENDING_REVIEW,
                information_source="geojson-import",
            ))
            created += 1
    audit_service.audit(
        db, actor_id=admin.id, action="mahalla.geojson_import", entity_type="mahalla",
        entity_id=None, details={"created": created, "updated": updated, "skipped": len(skipped)},
    )
    db.commit()
    return {"created": created, "updated": updated, "skipped": skipped[:50], "skipped_total": len(skipped)}


# ---------- Prevention inspectors ----------

def _inspector_or_404(db: Session, inspector_id: str) -> PreventionInspector:
    i = db.get(PreventionInspector, inspector_id)
    if i is None:
        raise HTTPException(status_code=404, detail="Inspector not found")
    return i


def _inspector_out(db: Session, i: PreventionInspector) -> dict:
    return PreventionInspectorOut.model_validate(i).model_dump() | {
        "mahallas": [
            {"id": m.id, "name": m.name, "district_name": m.district.name if m.district else None}
            for m in i.mahallas
        ]
    }


@router.get("/inspectors")
def list_inspectors(
    q: Optional[str] = None,
    status_filter: Optional[str] = Query(default=None, alias="status"),
    db: Session = Depends(get_db),
    _: User = Depends(AdminDep),
):
    qy = select(PreventionInspector).order_by(PreventionInspector.full_name)
    if q:
        qy = qy.where(PreventionInspector.full_name.ilike(f"%{q}%"))
    if status_filter:
        try:
            qy = qy.where(PreventionInspector.status == VerificationStatus(status_filter))
        except ValueError:
            raise HTTPException(status_code=422, detail="Invalid status")
    return [_inspector_out(db, i) for i in db.execute(qy.limit(1000)).scalars().all()]


@router.post("/inspectors", status_code=201)
def create_inspector(payload: PreventionInspectorIn, db: Session = Depends(get_db), admin: User = Depends(AdminDep)):
    data = payload.model_dump(exclude={"mahalla_ids"})
    i = PreventionInspector(**data)
    if payload.mahalla_ids:
        for mid in payload.mahalla_ids:
            m = db.get(Mahalla, mid)
            if m is None:
                raise HTTPException(status_code=404, detail=f"Mahalla not found: {mid}")
            i.mahallas.append(m)
    db.add(i)
    audit_service.audit(db, actor_id=admin.id, action="inspector.create", entity_type="prevention_inspector", entity_id=None, details={"name": i.full_name})
    db.commit()
    db.refresh(i)
    return _inspector_out(db, i)


@router.get("/inspectors/{inspector_id}")
def get_inspector(inspector_id: str, db: Session = Depends(get_db), _: User = Depends(AdminDep)):
    return _inspector_out(db, _inspector_or_404(db, inspector_id))


@router.patch("/inspectors/{inspector_id}")
def update_inspector(inspector_id: str, payload: PreventionInspectorUpdate, db: Session = Depends(get_db), admin: User = Depends(AdminDep)):
    i = _inspector_or_404(db, inspector_id)
    data = payload.model_dump(exclude_unset=True)
    mahalla_ids = data.pop("mahalla_ids", None)
    for k, v in data.items():
        setattr(i, k, v)
    if payload.status == VerificationStatus.VERIFIED:
        from datetime import datetime, timezone
        i.last_verified_at = datetime.now(timezone.utc)
    if mahalla_ids is not None:
        i.mahallas = [db.get(Mahalla, mid) for mid in mahalla_ids if db.get(Mahalla, mid)]
    audit_service.audit(db, actor_id=admin.id, action="inspector.update", entity_type="prevention_inspector", entity_id=i.id, details={"fields": sorted(data.keys())})
    db.commit()
    db.refresh(i)
    return _inspector_out(db, i)


@router.delete("/inspectors/{inspector_id}", status_code=204)
def delete_inspector(inspector_id: str, db: Session = Depends(get_db), admin: User = Depends(AdminDep)):
    i = _inspector_or_404(db, inspector_id)
    audit_service.audit(db, actor_id=admin.id, action="inspector.delete", entity_type="prevention_inspector", entity_id=i.id, details={"name": i.full_name})
    db.delete(i)
    db.commit()


class InspectorAssign(BaseModel):
    mahalla_id: str


@router.post("/inspectors/{inspector_id}/mahallas", status_code=201)
def assign_inspector_mahalla(inspector_id: str, payload: InspectorAssign, db: Session = Depends(get_db), admin: User = Depends(AdminDep)):
    i = _inspector_or_404(db, inspector_id)
    m = db.get(Mahalla, payload.mahalla_id)
    if m is None:
        raise HTTPException(status_code=404, detail="Mahalla not found")
    if m not in i.mahallas:
        i.mahallas.append(m)
        audit_service.audit(db, actor_id=admin.id, action="inspector.assign", entity_type="prevention_inspector", entity_id=i.id, details={"mahalla_id": m.id, "mahalla": m.name})
        db.commit()
    return {"inspector_id": i.id, "mahalla_id": m.id}


@router.delete("/inspectors/{inspector_id}/mahallas/{mahalla_id}", status_code=204)
def unassign_inspector_mahalla(inspector_id: str, mahalla_id: str, db: Session = Depends(get_db), admin: User = Depends(AdminDep)):
    i = _inspector_or_404(db, inspector_id)
    m = db.get(Mahalla, mahalla_id)
    if m is not None and m in i.mahallas:
        i.mahallas.remove(m)
        audit_service.audit(db, actor_id=admin.id, action="inspector.unassign", entity_type="prevention_inspector", entity_id=i.id, details={"mahalla_id": m.id})
        db.commit()
