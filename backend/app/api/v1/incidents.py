"""Citizen/employee incident messages — the public side of the moderation
pipeline.

Any authenticated user may submit an incident report (title, description,
category, optional photos, optional coordinates). Submissions enter status
PENDING and never affect the district Safety Score until an admin verifies
them. Authors can edit/delete their own item while it is still pending.
Complaints go to the admin queue and never change status by themselves.
"""
import os
import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.api.deps import get_db
from app.core.config import settings
from app.core.deps import get_current_user
from app.models import (
    COMPLAINT_REASONS,
    NewsCategory,
    NewsComment,
    NewsComplaint,
    NewsEvent,
    NewsStatus,
    Role,
    SourceReliability,
    SourceType,
    User,
)
from app.schemas.news import NewsOut
from app.services import audit_service, geo_data
from app.services.classifier import classify_news
from app.services.notifications import notify, notify_role

router = APIRouter()

ALLOWED_EXT = {".jpg", ".jpeg", ".png", ".webp"}
MAX_PHOTO_BYTES = 8 * 1024 * 1024
EDITABLE = {NewsStatus.PENDING, NewsStatus.RAW, NewsStatus.PENDING_REVIEW, NewsStatus.UNDER_REVIEW}
CATEGORIES = {c.value for c in NewsCategory}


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


def _source_type(user: User) -> SourceType:
    return SourceType.OFFICER if user.role == Role.OFFICER else SourceType.CITIZEN


def _out(db: Session, n: NewsEvent, viewer: User) -> dict:
    data = NewsOut.model_validate(n).model_dump()
    data["district_name"] = _district_name(db, n.district_id)
    # citizens never see internal moderation comments handled elsewhere;
    # soft-deleted items are hidden from non-staff entirely
    return data


def _district_name(db: Session, shape_id: str | None) -> str | None:
    if not shape_id:
        return None
    f = geo_data.find_district(shape_id) or geo_data.find_region(shape_id)
    return f["properties"].get("shapeName") if f else None


def _get_visible(db: Session, news_id: str, user: User) -> NewsEvent:
    n = db.get(NewsEvent, news_id)
    if n is None or n.deleted_at is not None:
        raise HTTPException(status_code=404, detail="Incident not found")
    if user.role == Role.CITIZEN and n.author_id != user.id and n.status != NewsStatus.VERIFIED:
        raise HTTPException(status_code=404, detail="Incident not found")
    return n


def _comments_out(db: Session, news_id: str, user: User) -> list[dict]:
    q = select(NewsComment).where(NewsComment.news_id == news_id).order_by(NewsComment.created_at)
    rows = db.execute(q).scalars().all()
    out = []
    for c in rows:
        if c.is_internal and user.role == Role.CITIZEN:
            continue
        author = db.get(User, c.author_id)
        out.append({
            "id": c.id, "text": c.text, "is_internal": c.is_internal,
            "author_role": c.author_role,
            "author_name": author.full_name if author else "—",
            "created_at": c.created_at.isoformat() if c.created_at else None,
        })
    return out


# ---------------- submit ----------------

@router.post("", response_model=NewsOut, status_code=status.HTTP_201_CREATED)
async def submit_incident(
    title: str = Form(..., min_length=3, max_length=500),
    description: str = Form(..., min_length=10, max_length=5000),
    category: str = Form("OTHER"),
    occurred_at: str | None = Form(default=None),
    latitude: float | None = Form(default=None, ge=-90, le=90),
    longitude: float | None = Form(default=None, ge=-180, le=180),
    district_id: str | None = Form(default=None, max_length=50),
    region_id: str | None = Form(default=None, max_length=50),
    photos: list[UploadFile] = File(default=[]),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    if category not in CATEGORIES:
        raise HTTPException(status_code=400, detail="Invalid category")
    # rate limit: max 10 submissions per user per hour
    from datetime import timedelta
    hour_ago = datetime.now(timezone.utc) - timedelta(hours=1)
    recent = db.execute(
        select(func.count()).select_from(NewsEvent).where(
            NewsEvent.author_id == user.id,
            NewsEvent.created_at >= hour_ago,
            NewsEvent.deleted_at.is_(None),
        )
    ).scalar_one()
    if recent >= 10:
        raise HTTPException(status_code=429, detail="Too many submissions, try again later")

    occ = None
    if occurred_at:
        try:
            occ = datetime.fromisoformat(occurred_at.replace("Z", "+00:00"))
        except ValueError:
            raise HTTPException(status_code=400, detail="Invalid occurred_at")
    if occ is None:
        occ = datetime.now(timezone.utc)

    # dedupe: same author + same title within 24h
    dup = db.execute(
        select(NewsEvent).where(
            NewsEvent.author_id == user.id,
            NewsEvent.title == title.strip(),
            NewsEvent.created_at >= datetime.now(timezone.utc) - timedelta(hours=24),
            NewsEvent.deleted_at.is_(None),
        )
    ).scalar_one_or_none()
    if dup:
        raise HTTPException(status_code=409, detail="Duplicate submission")

    photo_urls = [_save_photo(p) for p in photos[:5]]
    st = _source_type(user)
    n = NewsEvent(
        title=title.strip(),
        description=description.strip(),
        source_name=user.full_name,
        source_url=None,
        source_reliability=SourceReliability.MEDIUM if st == SourceType.CITIZEN else SourceReliability.HIGH,
        category=NewsCategory(category),
        occurred_at=occ,
        latitude=latitude,
        longitude=longitude,
        district_id=district_id,
        region_id=region_id,
        status=NewsStatus.PENDING,
        source_type=st,
        author_id=user.id,
        author_role=user.role.value,
        photos=photo_urls,
    )
    db.add(n)
    db.flush()
    is_safety, cat, conf, summary = classify_news(n.title, n.description or "")
    n.ai_is_safety = is_safety
    n.ai_category = cat
    n.ai_confidence = conf
    n.ai_summary = summary
    audit_service.audit(db, actor_id=user.id, action="incident.submit", entity_type="news_event", entity_id=n.id,
                        details={"category": category, "source_type": st.value})
    # notify staff queue
    notify_role(db, Role.ADMIN, "incident.new", f"New incident: {n.title[:80]}",
                body=f"{user.full_name} · {category}", link="/admin/geo-data")
    if user.role != Role.OFFICER:
        notify_role(db, Role.OFFICER, "incident.new", f"New incident: {n.title[:80]}",
                    body=f"{user.full_name} · {category}", link="/officer/incidents")
    db.commit()
    db.refresh(n)
    return _out(db, n, user)


# ---------------- my items ----------------

@router.get("/mine", response_model=list[NewsOut])
def my_incidents(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    rows = db.execute(
        select(NewsEvent)
        .where(NewsEvent.author_id == user.id, NewsEvent.deleted_at.is_(None))
        .order_by(NewsEvent.created_at.desc())
        .limit(200)
    ).scalars().all()
    return [_out(db, n, user) for n in rows]


# ---------------- detail ----------------

@router.get("/{news_id}", response_model=NewsOut)
def get_incident(news_id: str, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    n = _get_visible(db, news_id, user)
    return _out(db, n, user)


@router.get("/{news_id}/comments")
def get_comments(news_id: str, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    _get_visible(db, news_id, user)
    return {"items": _comments_out(db, news_id, user)}


# ---------------- author edit/delete ----------------

@router.patch("/{news_id}", response_model=NewsOut)
async def update_own(
    news_id: str,
    title: str | None = Form(default=None),
    description: str | None = Form(default=None),
    category: str | None = Form(default=None),
    occurred_at: str | None = Form(default=None),
    latitude: float | None = Form(default=None),
    longitude: float | None = Form(default=None),
    district_id: str | None = Form(default=None),
    region_id: str | None = Form(default=None),
    photos: list[UploadFile] = File(default=[]),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    n = _get_visible(db, news_id, user)
    if n.author_id != user.id:
        raise HTTPException(status_code=403, detail="Not the author")
    if n.status not in EDITABLE:
        raise HTTPException(status_code=400, detail="Item already moderated")
    if title is not None:
        n.title = title.strip()
    if description is not None:
        n.description = description.strip()
    if category is not None:
        if category not in CATEGORIES:
            raise HTTPException(status_code=400, detail="Invalid category")
        n.category = NewsCategory(category)
    if occurred_at:
        try:
            n.occurred_at = datetime.fromisoformat(occurred_at.replace("Z", "+00:00"))
        except ValueError:
            raise HTTPException(status_code=400, detail="Invalid occurred_at")
    if latitude is not None:
        n.latitude = latitude
    if longitude is not None:
        n.longitude = longitude
    if district_id is not None:
        n.district_id = district_id or None
    if region_id is not None:
        n.region_id = region_id or None
    if photos:
        n.photos = [_save_photo(p) for p in photos[:5]]
    audit_service.audit(db, actor_id=user.id, action="incident.update", entity_type="news_event", entity_id=n.id)
    db.commit()
    db.refresh(n)
    return _out(db, n, user)


@router.delete("/{news_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_own(news_id: str, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    n = _get_visible(db, news_id, user)
    if n.author_id != user.id:
        raise HTTPException(status_code=403, detail="Not the author")
    if n.status not in EDITABLE:
        raise HTTPException(status_code=400, detail="Item already moderated")
    n.deleted_at = datetime.now(timezone.utc)
    n.deleted_by_id = user.id
    n.delete_reason = "author request"
    audit_service.audit(db, actor_id=user.id, action="incident.delete", entity_type="news_event", entity_id=n.id)
    db.commit()


# ---------------- comments ----------------

@router.post("/{news_id}/comments", status_code=status.HTTP_201_CREATED)
def add_comment(
    news_id: str,
    text: str = Form(..., min_length=1, max_length=2000),
    is_internal: bool = Form(default=False),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    n = _get_visible(db, news_id, user)
    internal = is_internal and user.role in (Role.OFFICER, Role.ADMIN)
    c = NewsComment(news_id=n.id, author_id=user.id, author_role=user.role.value, text=text.strip(), is_internal=internal)
    db.add(c)
    audit_service.audit(db, actor_id=user.id, action="incident.comment", entity_type="news_event", entity_id=n.id,
                        details={"internal": internal})
    db.commit()
    return {"id": c.id, "created": True}


# ---------------- complaints ----------------

@router.post("/{news_id}/complain", status_code=status.HTTP_201_CREATED)
def complain(
    news_id: str,
    reason: str = Form(...),
    details: str | None = Form(default=None),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    n = _get_visible(db, news_id, user)
    if reason not in COMPLAINT_REASONS:
        raise HTTPException(status_code=400, detail="Invalid reason")
    if n.author_id == user.id:
        raise HTTPException(status_code=400, detail="Cannot complain about own item")
    # one open complaint per user per item; cap 5 complaints per item per day
    existing = db.execute(
        select(NewsComplaint).where(NewsComplaint.news_id == n.id, NewsComplaint.user_id == user.id, NewsComplaint.status == "OPEN")
    ).scalar_one_or_none()
    if existing:
        raise HTTPException(status_code=409, detail="Complaint already submitted")
    today_count = db.execute(
        select(func.count()).select_from(NewsComplaint).where(
            NewsComplaint.news_id == n.id,
            NewsComplaint.created_at >= datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0),
        )
    ).scalar_one()
    if today_count >= 10:
        raise HTTPException(status_code=429, detail="Too many complaints")
    c = NewsComplaint(news_id=n.id, user_id=user.id, reason=reason, details=(details or "")[:1000] or None)
    db.add(c)
    audit_service.audit(db, actor_id=user.id, action="incident.complain", entity_type="news_event", entity_id=n.id,
                        details={"reason": reason})
    notify_role(db, Role.ADMIN, "complaint.new", f"Complaint: {n.title[:80]}",
                body=f"{user.full_name} · {reason}", link="/admin/geo-data")
    db.commit()
    return {"id": c.id, "status": "OPEN"}


# ---------------- officer queue ----------------


@router.get("", response_model=list[NewsOut])
def list_incidents(
    incident_status: str | None = Query(default=None, alias="status"),
    category: str | None = Query(default=None),
    district_id: str | None = Query(default=None),
    source_type: str | None = Query(default=None),
    q: str | None = Query(default=None),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Moderation queue. Citizens only ever see VERIFIED public items here;
    staff see everything (non-deleted)."""
    if user.role == Role.CITIZEN:
        query = select(NewsEvent).where(NewsEvent.status == NewsStatus.VERIFIED, NewsEvent.deleted_at.is_(None))
    else:
        query = select(NewsEvent).where(NewsEvent.deleted_at.is_(None))
        if incident_status:
            try:
                query = query.where(NewsEvent.status == NewsStatus(incident_status))
            except ValueError:
                raise HTTPException(status_code=400, detail="Invalid status")
        if category:
            try:
                query = query.where(NewsEvent.category == NewsCategory(category))
            except ValueError:
                raise HTTPException(status_code=400, detail="Invalid category")
        if district_id:
            query = query.where(NewsEvent.district_id == district_id)
        if source_type:
            try:
                query = query.where(NewsEvent.source_type == SourceType(source_type))
            except ValueError:
                raise HTTPException(status_code=400, detail="Invalid source_type")
        if q:
            query = query.where(or_(NewsEvent.title.ilike(f"%{q}%"), NewsEvent.description.ilike(f"%{q}%")))
    rows = db.execute(query.order_by(NewsEvent.created_at.desc()).limit(500)).scalars().all()
    return [_out(db, n, user) for n in rows]


# ---------------- officer actions ----------------

@router.post("/{news_id}/review", response_model=NewsOut)
def start_review(news_id: str, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    """Officer claims the item for review (UNDER_REVIEW)."""
    if user.role not in (Role.OFFICER, Role.ADMIN):
        raise HTTPException(status_code=403, detail="Staff only")
    n = db.get(NewsEvent, news_id)
    if n is None or n.deleted_at is not None:
        raise HTTPException(status_code=404, detail="Incident not found")
    if n.status not in (NewsStatus.PENDING, NewsStatus.PENDING_REVIEW, NewsStatus.RAW):
        raise HTTPException(status_code=400, detail="Item is not awaiting review")
    n.status = NewsStatus.UNDER_REVIEW
    audit_service.audit(db, actor_id=user.id, action="incident.review_start", entity_type="news_event", entity_id=n.id)
    if n.author_id:
        notify(db, n.author_id, "incident.review", "Your report is under review",
               body=n.title[:120], link="/incidents")
    db.commit()
    db.refresh(n)
    return _out(db, n, user)


@router.post("/{news_id}/escalate", response_model=NewsOut)
def escalate(news_id: str, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    """Officer forwards the item to admin queue (stays UNDER_REVIEW/PENDING_REVIEW)."""
    if user.role not in (Role.OFFICER, Role.ADMIN):
        raise HTTPException(status_code=403, detail="Staff only")
    n = db.get(NewsEvent, news_id)
    if n is None or n.deleted_at is not None:
        raise HTTPException(status_code=404, detail="Incident not found")
    n.status = NewsStatus.PENDING_REVIEW
    audit_service.audit(db, actor_id=user.id, action="incident.escalate", entity_type="news_event", entity_id=n.id)
    notify_role(db, Role.ADMIN, "incident.escalated", f"Escalated: {n.title[:80]}",
                body=f"By {user.full_name}", link="/admin/geo-data")
    db.commit()
    db.refresh(n)
    return _out(db, n, user)
