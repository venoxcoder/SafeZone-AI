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
