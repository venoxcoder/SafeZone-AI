"""AI territory assessment — computed on demand from verified report data.

Two assessments are kept strictly separate:
- AI assessment: this module (score/color/confidence/explanation factors).
- Officer assessment: TerritoryAssessment rows submitted by inspectors.

Nothing here writes to the database; the AI view is always derived from the
latest report data so it "updates when new relevant data becomes available".
"""
from __future__ import annotations

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import Mahalla, Report, ReportStatus

# score weights (out of 100)
_W_CRITICAL = 25
_W_HIGH = 15
_W_UNRESOLVED = 6
_W_RESOLVED = 2
_MIN_SCORE = 0

_COLOR_BY_SCORE = [(80, "GREEN"), (50, "YELLOW"), (0, "RED")]


def _color_for_score(score: int) -> str:
    for threshold, color in _COLOR_BY_SCORE:
        if score >= threshold:
            return color
    return "RED"


def compute_ai_assessment(db: Session, mahalla: Mahalla) -> dict:
    rows = db.execute(
        select(Report.priority, Report.status, func.count())
        .where(Report.mahalla_id == mahalla.id)
        .group_by(Report.priority, Report.status)
    ).all()

    total = sum(c for _, _, c in rows)
    unresolved = sum(c for _, s, c in rows if s not in (ReportStatus.RESOLVED, ReportStatus.CLOSED))
    critical = sum(c for p, _, c in rows if p and p.value == "CRITICAL")
    high = sum(c for p, _, c in rows if p and p.value == "HIGH")

    score = 100
    score -= critical * _W_CRITICAL
    score -= high * _W_HIGH
    score -= unresolved * _W_UNRESOLVED
    score -= (total - unresolved) * _W_RESOLVED
    score = max(_MIN_SCORE, score)

    # confidence reflects how much verified data backs the score
    if total == 0:
        confidence = "LOW"
    elif total < 3:
        confidence = "MEDIUM"
    else:
        confidence = "HIGH"

    factors = []
    if critical:
        factors.append({"code": "critical_reports", "count": critical})
    if high:
        factors.append({"code": "high_priority_reports", "count": high})
    if unresolved:
        factors.append({"code": "unresolved_reports", "count": unresolved})
    if total - unresolved:
        factors.append({"code": "resolved_reports", "count": total - unresolved})

    return {
        "score": score,
        "color": _color_for_score(score),
        "confidence": confidence,
        "report_count": total,
        "factors": factors,
    }
