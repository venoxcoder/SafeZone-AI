"""News intelligence admin workflow.

Lifecycle: RAW -> ANALYZED -> PENDING_REVIEW -> VERIFIED | REJECTED.
AI triage (classifier.classify_news) runs on create/update of text fields and
stores suggestions — it never verifies. Only admins verify; every mutation is
audit-logged.
"""
import hashlib
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import get_db
from app.core.deps import require_role
from app.models import (
    FALSE_REASONS,
    NewsCategory,
    NewsComplaint,
    NewsEvent,
    NewsStatus,
    SourceReliability,
    User,
)
from app.schemas.news import NewsCreate, NewsOut, NewsReject, NewsUpdate
from app.services import audit_service, geo_data
from app.services.classifier import classify_news
from app.services.notifications import notify, notify_role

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


class NewsFetchIn(BaseModel):
    verify: bool = False
    limit: int = Field(default=30, ge=1, le=100)


@router.post("/fetch")
def fetch_external_news(
    payload: NewsFetchIn,
    db: Session = Depends(get_db),
    admin: User = Depends(AdminDep),
):
    """Pull real safety news from configured RSS feeds (Kun.uz, Daryo, Vesti,
    Nuz) into the moderation queue. Items land as PENDING_REVIEW (or VERIFIED
    when verify=true) — never auto-published without the flag."""
    from app.scripts.fetch_news import run_fetch

    stats = run_fetch(db, verify=payload.verify, limit=payload.limit)
    audit_service.audit(
        db, actor_id=admin.id, action="news.fetch_external",
        entity_type="news_event", entity_id=None,
        details=stats,
    )
    db.commit()
    return stats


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


# ---------------- complaints queue + stats (declared before /{news_id}) ----------------


@router.get("/complaints")
def list_complaints(
    complaint_status: str | None = Query(default="OPEN", alias="status"),
    db: Session = Depends(get_db),
    _: User = Depends(AdminDep),
):
    q = select(NewsComplaint).order_by(NewsComplaint.created_at.desc()).limit(500)
    if complaint_status:
        q = q.where(NewsComplaint.status == complaint_status)
    rows = db.execute(q).scalars().all()
    out = []
    for c in rows:
        n = db.get(NewsEvent, c.news_id)
        u = db.get(User, c.user_id)
        out.append({
            "id": c.id, "news_id": c.news_id,
            "news_title": n.title if n else "—",
            "news_status": n.status.value if n else None,
            "complainant": u.full_name if u else "—",
            "reason": c.reason, "details": c.details,
            "status": c.status, "resolution": c.resolution,
            "created_at": c.created_at.isoformat() if c.created_at else None,
        })
    return out


class ComplaintResolve(BaseModel):
    resolution: str = Field(min_length=2, max_length=500)


@router.post("/complaints/{complaint_id}/resolve")
def resolve_complaint(
    complaint_id: str,
    payload: ComplaintResolve,
    db: Session = Depends(get_db),
    admin: User = Depends(AdminDep),
):
    c = db.get(NewsComplaint, complaint_id)
    if c is None:
        raise HTTPException(status_code=404, detail="Complaint not found")
    c.status = "RESOLVED"
    c.resolved_by_id = admin.id
    c.resolved_at = datetime.now(timezone.utc)
    c.resolution = payload.resolution
    audit_service.audit(db, actor_id=admin.id, action="complaint.resolve", entity_type="news_complaint", entity_id=c.id,
                        details={"resolution": payload.resolution})
    db.commit()
    return {"id": c.id, "status": "RESOLVED"}


@router.get("/moderation/stats")
def moderation_stats(db: Session = Depends(get_db), _: User = Depends(AdminDep)):
    rows = db.execute(
        select(NewsEvent.status, func.count()).where(NewsEvent.deleted_at.is_(None)).group_by(NewsEvent.status)
    ).all()
    open_complaints = db.execute(
        select(func.count()).select_from(NewsComplaint).where(NewsComplaint.status == "OPEN")
    ).scalar_one()
    by_status = {s.value: c for s, c in rows}
    return {
        "pending": by_status.get("PENDING", 0) + by_status.get("PENDING_REVIEW", 0) + by_status.get("RAW", 0) + by_status.get("ANALYZED", 0),
        "under_review": by_status.get("UNDER_REVIEW", 0),
        "verified": by_status.get("VERIFIED", 0),
        "rejected": by_status.get("REJECTED", 0),
        "false_information": by_status.get("FALSE_INFORMATION", 0),
        "archived": by_status.get("ARCHIVED", 0),
        "open_complaints": open_complaints,
    }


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
    if n.author_id:
        notify(db, n.author_id, "incident.verified", "Your report was verified",
               body=n.title[:120], link="/incidents")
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
    if n.author_id:
        notify(db, n.author_id, "incident.rejected", "Your report was rejected",
               body=(payload.reason or n.title[:120]), link="/incidents")
    db.commit()
    db.refresh(n)
    return _out(db, n)


class FalseInfoPayload(BaseModel):
    reason: str = Field(..., pattern="^(" + "|".join(FALSE_REASONS) + ")$")
    details: str | None = Field(default=None, max_length=1000)


@router.post("/{news_id}/mark-false", response_model=NewsOut)
def mark_false(
    news_id: str,
    payload: FalseInfoPayload,
    db: Session = Depends(get_db),
    admin: User = Depends(AdminDep),
):
    """FALSE_INFORMATION — excluded from Safety Score/heatmap immediately
    (risk engine only counts VERIFIED items)."""
    n = _get_or_404(db, news_id)
    prev = n.status.value
    n.status = NewsStatus.FALSE_INFORMATION
    n.false_reason = payload.reason
    n.reject_reason = payload.details or payload.reason
    audit_service.audit(db, actor_id=admin.id, action="news.mark_false", entity_type="news_event", entity_id=n.id,
                        details={"reason": payload.reason, "prev_status": prev})
    if n.author_id:
        notify(db, n.author_id, "incident.false", "Your report was marked as false information",
               body=f"{payload.reason}: {(payload.details or '')[:100]}", link="/incidents")
    db.commit()
    db.refresh(n)
    return _out(db, n)


@router.post("/{news_id}/archive", response_model=NewsOut)
def archive_news(news_id: str, db: Session = Depends(get_db), admin: User = Depends(AdminDep)):
    n = _get_or_404(db, news_id)
    n.status = NewsStatus.ARCHIVED
    n.archived_at = datetime.now(timezone.utc)
    audit_service.audit(db, actor_id=admin.id, action="news.archive", entity_type="news_event", entity_id=n.id)
    if n.author_id:
        notify(db, n.author_id, "incident.archived", "Your report was archived", body=n.title[:120], link="/incidents")
    db.commit()
    db.refresh(n)
    return _out(db, n)


@router.post("/{news_id}/restore", response_model=NewsOut)
def restore_news(news_id: str, db: Session = Depends(get_db), admin: User = Depends(AdminDep)):
    """Return a rejected/false/archived item to the review queue."""
    n = _get_or_404(db, news_id)
    if n.status not in (NewsStatus.REJECTED, NewsStatus.FALSE_INFORMATION, NewsStatus.ARCHIVED):
        raise HTTPException(status_code=400, detail="Item is not in a restorable state")
    n.status = NewsStatus.PENDING_REVIEW
    n.reject_reason = None
    n.false_reason = None
    n.archived_at = None
    audit_service.audit(db, actor_id=admin.id, action="news.restore", entity_type="news_event", entity_id=n.id)
    if n.author_id:
        notify(db, n.author_id, "incident.restored", "Your report was returned for review", body=n.title[:120], link="/incidents")
    db.commit()
    db.refresh(n)
    return _out(db, n)


class HardDeletePayload(BaseModel):
    confirm: bool = False
    reason: str | None = Field(default=None, max_length=500)


@router.delete("/{news_id}")
def hard_delete_news(
    news_id: str,
    payload: HardDeletePayload,
    db: Session = Depends(get_db),
    admin: User = Depends(AdminDep),
):
    """Permanent deletion — explicit confirm=true required; audit-logged."""
    if not payload.confirm:
        raise HTTPException(status_code=400, detail="Set confirm=true to permanently delete")
    n = _get_or_404(db, news_id)
    audit_service.audit(db, actor_id=admin.id, action="news.hard_delete", entity_type="news_event", entity_id=n.id,
                        details={"title": n.title, "reason": payload.reason})
    db.delete(n)
    db.commit()
    return {"deleted": True}

