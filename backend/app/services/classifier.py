"""Lightweight keyword heuristic used as a PLACEHOLDER for the future real AI
classification pipeline. It only suggests category/priority hints stored on the
report for officer review — it never makes autonomous decisions."""
import re

from app.models import Priority, ReportCategory

_KEYWORDS: dict[ReportCategory, list[str]] = {
    ReportCategory.MEDICAL: ["hospital", "doctor", "ambulance", "medical", "sick", "injured", "heart", "unconscious", "кasал", "шифокор", "дам", "тиббий", "врач", "больн", "травм"],
    ReportCategory.FIRE: ["fire", "smoke", "burning", "flame", "yangin", "yong'in", "ot", "nar", "пожар", "огонь", "дым", "горит"],
    ReportCategory.CRIME: ["theft", "robbery", "steal", "attack", "weapon", "gun", "knife", "fraud", "og'irlik", "qaroqchilik", "urush", "bomba", "газ", "краж", "ограблен", "оружи"],
    ReportCategory.TRAFFIC: ["accident", "car", "vehicle", "traffic", "road", "crash", "авария", "машина", "дорога", "транспорт"],
    ReportCategory.HAZMAT: ["chemical", "gas leak", "explosion", "hazmat", "poison", "xavfli", "portlash", "kimyoviy", "взрыв", "яд"],
    ReportCategory.OTHER: [],
}

_URGENT = re.compile(r"\b(urgent|emergency|now|immediately|critical| Help me|помогите|срочно|живо|yordam bering)\b", re.IGNORECASE)


def classify(text: str) -> tuple[ReportCategory, Priority]:
    lowered = text.lower()
    best_category = ReportCategory.OTHER
    best_score = 0
    for category, keywords in _KEYWORDS.items():
        score = sum(1 for kw in keywords if kw in lowered)
        if score > best_score:
            best_score = score
            best_category = category

    priority = Priority.MEDIUM
    if _URGENT.search(lowered):
        priority = Priority.CRITICAL
    elif best_score >= 2:
        priority = Priority.HIGH
    elif best_score == 0:
        priority = Priority.LOW
    return best_category, priority


# ---------- news intelligence (placeholder heuristic, same philosophy) ----------

NEWS_CATEGORY_KEYWORDS: dict[str, list[str]] = {
    "ROAD": ["accident", "crash", "traffic", "road", "highway", "авария", "дорог", "yo'l", "yo‘l", "transport", "collision", "ремонт дорог"],
    "FIRE": ["fire", "blaze", "burning", "smoke", "yangin", "yong'in", "пожар", "ot "],
    "INFRASTRUCTURE": ["infrastructure", "bridge", "water supply", "power outage", "electricity", "pipeline", "infratuzilma", "infratuzilma", "-коммунал", "komunal", "electric", "трубопровод", "мост"],
    "UNSAFE_AREA": ["unsafe", "dangerous area", "crime", "xavfli hudud", "xavfsizlik", "crime wave", "qaroqchilik", "уголовн"],
    "PUBLIC_ORDER": ["protest", "riot", "public order", "demonstration", "miting", "namoyish", "tartib", "беспорядк"],
    "NATURAL_DISASTER": ["earthquake", "flood", "mudslide", "storm", "zilzila", "sel", "tabiiy ofat", "flooding", "землетряс", "наводнен"],
    "OTHER": [],
}

_SAFETY_RE = re.compile(
    r"(accident|fire|crash|explosion|earthquake|flood|attack|robbery|injur|death|died|emergency|unsafe|danger|hazard|"
    r"авария|пожар|взрыв|землетряс|наводнен|ранени|погиб|краж|ограблен|беспорядк|"
    r"yo'l hodisa|transport hodisa|xavf|ofat|yong'in|portlash|zilzila)",
    re.IGNORECASE,
)


def classify_news(title: str, text: str = "") -> tuple[bool, str, float, str | None]:
    """Heuristic news triage -> (is_safety_related, suggested_category, confidence, summary_hint).

    Confidence is intentionally modest: keyword matching is not real AI and the
    result always requires admin verification before it affects the heatmap.
    """
    hay = f"{title} {text}".lower()
    is_safety = bool(_SAFETY_RE.search(hay))
    if not is_safety:
        return False, "OTHER", 0.2, None
    best_cat, best = "OTHER", 0
    for cat, kws in NEWS_CATEGORY_KEYWORDS.items():
        score = sum(1 for kw in kws if kw in hay)
        if score > best:
            best, best_cat = score, cat
    confidence = min(0.9, 0.45 + best * 0.15) if best else 0.4
    return True, best_cat, confidence, title[:200]
