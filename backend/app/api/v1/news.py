"""News intelligence admin workflow.

Lifecycle: RAW -> ANALYZED -> PENDING_REVIEW -> VERIFIED | REJECTED.
AI triage (classifier.classify_news) runs on create/update of text fields and
stores suggestions — it never verifies. Only admins verify; every mutation is
audit-logged.
"""
import hashlib
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_db
from app.core.deps import require_role
from app.models import NewsCategory, NewsEvent, NewsStatus, SourceReliability, User
from app.schemas.news import NewsCreate, NewsOut, NewsReject, NewsUpdate
from app.services import audit_service, geo_data
from app.services.classifier import classify_news

router = APIRouter()
AdminDep = require_role("ADMIN")


def _dedupe_hash(title: str, source_url: str | None, occurred_at: datetime) -> str:
    raw = f"{title.strip().lower()}|{(source_url or '').strip().lower()}|{occurred_at.date()}"
    return hashlib.sha256(raw.encode()).hexdigest()


def _district_name(db: Session, shape_id: str | None) -> str | None:
    if not shape_id:
        return None
    f = geo_data.find_district(shape_id) or geo_data.find_region(shape_id)
    return f["properties"].get("shapeName") if f else None


def _out(db: Session, n: NewsEvent) -> dict:
    data = NewsOut.model_validate(n).model_dump()
    data["district_name"] = _district_name(db, n.district_id)
    return data


def _apply_ai(db: Session, n: NewsEvent) -> None:
    is_safety, cat, conf, summary = classify_news(n.title, n.description or "")
    n.ai_is_safety = is_safety
    n.ai_category = cat
    n.ai_confidence = conf
    n.ai_summary = summary
    if n.status == NewsStatus.RAW:
        n.status = NewsStatus.PENDING_REVIEW if is_safety else NewsStatus.REJECTED


def _get_or_404(db: Session, news_id: str) -> NewsEvent:
    n = db.get(NewsEvent, news_id)
    if n is None:
        raise HTTPException(status_code=404, detail="News item not found")
    return n


@router.get("", response_model=list[NewsOut])
def list_news(
    news_status: str | None = Query(default=None, alias="status"),
    category: str | None = Query(default=None),
    db: Session = Depends(get_db),
    _: User = Depends(AdminDep),
):
    q = select(NewsEvent).order_by(NewsEvent.occurred_at.desc()).limit(1000)
    if news_status:
        try:
            q = q.where(NewsEvent.status == NewsStatus(news_status))
        except ValueError:
            raise HTTPException(status_code=400, detail="Invalid status")
    if category:
        try:
            q = q.where(NewsEvent.category == NewsCategory(category))
        except ValueError:
            raise HTTPException(status_code=400, detail="Invalid category")
    return [_out(db, n) for n in db.execute(q).scalars().all()]


@router.post("", response_model=NewsOut, status_code=status.HTTP_201_CREATED)
def create_news(
    payload: NewsCreate,
    db: Session = Depends(get_db),
    admin: User = Depends(AdminDep),
):
    dup = db.execute(
        select(NewsEvent).where(
            NewsEvent.dedupe_hash == _dedupe_hash(payload.title, payload.source_url, payload.occurred_at)
        )
    ).scalar_one_or_none()
    if dup:
        raise HTTPException(status_code=409, detail="Duplicate news item")

    n = NewsEvent(
        title=payload.title,
        description=payload.description,
        source_name=payload.source_name,
        source_url=payload.source_url,
        source_reliability=SourceReliability(payload.source_reliability),
        category=NewsCategory(payload.category),
        occurred_at=payload.occurred_at,
        latitude=payload.latitude,
        longitude=payload.longitude,
        district_id=payload.district_id,
        region_id=payload.region_id,
        dedupe_hash=_dedupe_hash(payload.title, payload.source_url, payload.occurred_at),
    )
    db.add(n)
    db.flush()
    _apply_ai(db, n)
    if payload.auto_verify and n.status == NewsStatus.PENDING_REVIEW:
        n.status = NewsStatus.VERIFIED
        n.verified_by_id = admin.id
        n.verified_at = datetime.now(timezone.utc)
    audit_service.audit(db, actor_id=admin.id, action="news.create", entity_type="news_event", entity_id=n.id,
                        details={"title": n.title, "status": n.status.value, "ai_category": n.ai_category})
    db.commit()
    db.refresh(n)
    return _out(db, n)


@router.patch("/{news_id}", response_model=NewsOut)
def update_news(
    news_id: str,
    payload: NewsUpdate,
    db: Session = Depends(get_db),
    admin: User = Depends(AdminDep),
):
    n = _get_or_404(db, news_id)
    fields = payload.model_dump(exclude_unset=True)
    text_changed = "title" in fields or "description" in fields
    for k, v in fields.items():
        if k == "category" and v is not None:
            v = NewsCategory(v)
        elif k == "source_reliability" and v is not None:
            v = SourceReliability(v)
        setattr(n, k, v)
    if text_changed:
        _apply_ai(db, n)
        if n.status == NewsStatus.REJECTED and n.ai_is_safety:
            n.status = NewsStatus.PENDING_REVIEW
    n.dedupe_hash = _dedupe_hash(n.title, n.source_url, n.occurred_at)
    audit_service.audit(db, actor_id=admin.id, action="news.update", entity_type="news_event", entity_id=n.id,
                        details={"fields": sorted(fields.keys())})
    db.commit()
    db.refresh(n)
    return _out(db, n)


@router.post("/{news_id}/verify", response_model=NewsOut)
def verify_news(news_id: str, db: Session = Depends(get_db), admin: User = Depends(AdminDep)):
    n = _get_or_404(db, news_id)
    if n.status == NewsStatus.REJECTED:
        raise HTTPException(status_code=400, detail="Cannot verify a rejected item")
    n.status = NewsStatus.VERIFIED
    n.verified_by_id = admin.id
    n.verified_at = datetime.now(timezone.utc)
    n.reject_reason = None
    audit_service.audit(db, actor_id=admin.id, action="news.verify", entity_type="news_event", entity_id=n.id)
    db.commit()
    db.refresh(n)
    return _out(db, n)


@router.post("/{news_id}/reject", response_model=NewsOut)
def reject_news(
    news_id: str,
    payload: NewsReject,
    db: Session = Depends(get_db),
    admin: User = Depends(AdminDep),
):
    n = _get_or_404(db, news_id)
    n.status = NewsStatus.REJECTED
    n.reject_reason = payload.reason
    audit_service.audit(db, actor_id=admin.id, action="news.reject", entity_type="news_event", entity_id=n.id,
                        details={"reason": payload.reason})
    db.commit()
    db.refresh(n)
    return _out(db, n)
