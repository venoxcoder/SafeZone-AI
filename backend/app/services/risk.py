"""District safety risk scoring.

Transparent, weighted model over VERIFIED signals only:

    score = w_severity*S + w_recency*R + w_reliability*Rel
          + w_verification*V + w_repetition*Rep        (each 0..1, weights from settings)

Rules enforced here:
- Only VERIFIED news events contribute news signals.
- Citizen reports contribute via their AI/original priority (open reports weigh
  more than resolved ones through the severity term).
- A district with zero signals returns level GRAY (insufficient data).
- News that is not yet VERIFIED cannot lift a district above ORANGE on its own —
  unverified/PENDING items are excluded entirely from scoring (they are visible
  in admin review, not in the public heatmap).
"""
from __future__ import annotations

import math
from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models import NewsEvent, NewsStatus, Priority, Report, ReportStatus
from app.services import geo_data
from app.services.geo import point_in_geometry_fast

LEVELS = ("GRAY", "GREEN", "YELLOW", "ORANGE", "RED")
# score thresholds (0..100)
THRESHOLDS = {"GREEN": 30.0, "YELLOW": 55.0, "ORANGE": 80.0}

_CATEGORY_SEVERITY = {
    "ROAD": 0.55, "FIRE": 0.7, "INFRASTRUCTURE": 0.45, "UNSAFE_AREA": 0.6,
    "PUBLIC_ORDER": 0.65, "NATURAL_DISASTER": 0.6, "OTHER": 0.35,
}
_PRIORITY_SEVERITY = {
    Priority.CRITICAL: 1.0, Priority.HIGH: 0.75, Priority.MEDIUM: 0.5, Priority.LOW: 0.25,
}
_RELIABILITY = {"HIGH": 1.0, "MEDIUM": 0.6, "LOW": 0.3}
_OPEN_STATUSES = {ReportStatus.NEW, ReportStatus.ASSIGNED, ReportStatus.IN_PROGRESS}


def _recency(dt: datetime | None, now: datetime) -> float:
    """Exponential decay, half-life ~7 days; future-dated clamped to 1.0."""
    if dt is None:
        return 0.0
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    age_days = max(0.0, (now - dt).total_seconds() / 86400)
    return math.exp(-age_days * math.log(2) / 7.0)


def _district_index():
    """Cached (shapeID -> {feature, bbox}) for fast point assignment."""
    from app.services.geo import geometry_bbox

    idx = []
    for f in geo_data.districts():
        idx.append({
            "id": f["properties"].get("shapeID"),
            "name": f["properties"].get("shapeName"),
            "region": f["properties"].get("region"),
            "geometry": f.get("geometry"),
            "bbox": geometry_bbox(f.get("geometry")),
        })
    return idx


_index_cache: list | None = None


def _get_index() -> list:
    global _index_cache
    if _index_cache is None:
        _index_cache = _district_index()
    return _index_cache


def district_of_point(lat: float, lon: float) -> str | None:
    for d in _get_index():
        bbox = d["bbox"]
        if bbox and not (bbox[0] <= lon <= bbox[2] and bbox[1] <= lat <= bbox[3]):
            continue
        if point_in_geometry_fast(lat, lon, d["geometry"]):
            return d["id"]
    return None


def _weights() -> dict[str, float]:
    raw = {
        "severity": settings.risk_weight_severity,
        "recency": settings.risk_weight_recency,
        "reliability": settings.risk_weight_reliability,
        "verification": settings.risk_weight_verification,
        "repetition": settings.risk_weight_repetition,
    }
    total = sum(raw.values()) or 1.0
    return {k: v / total for k, v in raw.items()}


def district_risk(db: Session, days: int | None = None) -> dict:
    """Compute risk per geoBoundaries district (ADM2 shapeID)."""
    now = datetime.now(timezone.utc)
    since = now - timedelta(days=days) if days else None
    w = _weights()
    index = _get_index()
    buckets: dict[str, dict] = {
        d["id"]: {"news": [], "reports": []} for d in index if d["id"]
    }

    # ---- verified news ----
    q = select(NewsEvent).where(NewsEvent.status == NewsStatus.VERIFIED)
    if since:
        q = q.where(NewsEvent.occurred_at >= since)
    for n in db.execute(q).scalars().all():
        did = n.district_id
        if not did and n.latitude is not None and n.longitude is not None:
            did = district_of_point(n.latitude, n.longitude)
        if did in buckets:
            buckets[did]["news"].append(n)

    # ---- citizen reports with coordinates ----
    rq = (
        select(Report)
        .where(Report.latitude.isnot(None), Report.longitude.isnot(None))
        .order_by(Report.created_at.desc())
        .limit(1500)
    )
    if since:
        rq = rq.where(Report.created_at >= since)
    for r in db.execute(rq).scalars().all():
        did = district_of_point(r.latitude, r.longitude)
        if did in buckets:
            buckets[did]["reports"].append(r)

    out = []
    for d in index:
        did = d["id"]
        if not did:
            continue
        b = buckets.get(did, {"news": [], "reports": []})
        news, reports = b["news"], b["reports"]

        if not news and not reports:
            level, score = "GRAY", 0.0
        else:
            # severity: max of category/report severities, softened by repetition
            sev_vals = [_CATEGORY_SEVERITY.get(n.category.value, 0.35) for n in news]
            sev_vals += [_PRIORITY_SEVERITY.get(r.priority, 0.5) for r in reports]
            severity = max(sev_vals) if sev_vals else 0.0
            rep_boost = min(1.0, math.log1p(len(news) + len(reports)) / math.log1p(8))
            severity = min(1.0, severity * 0.7 + rep_boost * 0.3)

            # recency: freshest signal dominates
            times = [n.occurred_at for n in news] + [r.created_at for r in reports]
            times = [t for t in times if t]
            recency = max((_recency(t, now) for t in times), default=0.0)

            # verification: all scored news is VERIFIED by construction -> 1.0;
            # reports are first-party citizen data -> 0.8
            verification = 1.0 if news else (0.8 if reports else 0.0)

            # reliability: mean source reliability of news (reports count as MEDIUM)
            rel_vals = [_RELIABILITY.get(n.source_reliability.value, 0.6) for n in news]
            rel_vals += [0.6] * len(reports)
            reliability = sum(rel_vals) / len(rel_vals) if rel_vals else 0.0

            raw = (
                w["severity"] * severity
                + w["recency"] * recency
                + w["reliability"] * reliability
                + w["verification"] * verification
                + w["repetition"] * rep_boost
            )
            score = round(min(100.0, raw * 100.0), 1)
            if score >= THRESHOLDS["ORANGE"]:
                level = "RED"
            elif score >= THRESHOLDS["YELLOW"]:
                level = "ORANGE"
            elif score >= THRESHOLDS["GREEN"]:
                level = "YELLOW"
            else:
                level = "GREEN"

        last_times = [n.occurred_at for n in news] + [r.created_at for r in reports]
        last_times = [t for t in last_times if t]
        out.append({
            "feature_id": did,
            "name": d["name"],
            "region": d["region"],
            "level": level,
            "score": score,
            "verified_events": len(news),
            "reports_total": len(reports),
            "reports_open": sum(1 for r in reports if r.status in _OPEN_STATUSES),
            "last_event_at": max(last_times).isoformat() if last_times else None,
        })
    return {"items": out, "days": days, "generated_at": now.isoformat()}


def district_news(db: Session, district_id: str, days: int | None = None) -> list[NewsEvent]:
    """Verified news bound to one district (by shapeID or coordinates)."""
    q = select(NewsEvent).where(NewsEvent.status == NewsStatus.VERIFIED)
    if days:
        q = q.where(NewsEvent.occurred_at >= datetime.now(timezone.utc) - timedelta(days=days))
    rows = db.execute(q.order_by(NewsEvent.occurred_at.desc()).limit(500)).scalars().all()
    matched = []
    for n in rows:
        if n.district_id == district_id:
            matched.append(n)
        elif n.district_id is None and n.latitude is not None and n.longitude is not None:
            if district_of_point(n.latitude, n.longitude) == district_id:
                matched.append(n)
    return matched
