"""Fetch real safety-related news from Uzbek RSS feeds into news_events.

Usage:
    python -m app.scripts.fetch_news            # fetch + store as RAW (needs review)
    python -m app.scripts.fetch_news --verify   # also mark fetched items VERIFIED

Items are deduplicated by (title, source_url, date). Only items describing a
safety incident (fire, accident, crime, disaster, infrastructure failure)
AND locatable to an administrative district are kept; everything else is
skipped. Nothing is auto-published unless --verify is passed — the default
flow leaves items RAW/PENDING_REVIEW for admin moderation.
"""
from __future__ import annotations

import argparse
import hashlib
import re
import sys
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from html import unescape

import httpx
from sqlalchemy import select

from app.db.session import SessionLocal
from app.models.news import NewsCategory, NewsEvent, NewsStatus, SourceReliability, SourceType
from app.services import geo_data
from app.services.classifier import classify_news

FEEDS = [
    ("Kun.uz", "https://kun.uz/news/rss?lang=ru", SourceReliability.HIGH),
    ("Kun.uz", "https://kun.uz/news/rss", SourceReliability.MEDIUM),
    ("Daryo.uz", "https://daryo.uz/rss/", SourceReliability.MEDIUM),
    ("Vesti.uz", "https://vesti.uz/feed/", SourceReliability.MEDIUM),
    ("Nuz.uz", "https://nuz.uz/feed/", SourceReliability.MEDIUM),
    ("Daryo.uz", "https://daryo.uz/rss/?lang=ru", SourceReliability.MEDIUM),
]

# Incident keywords per category. Matched as substrings on lowercased text;
# short/risky stems are wrapped with word boundaries by _has_kw().
SAFETY_KEYWORDS: dict[NewsCategory, tuple[str, ...]] = {
    NewsCategory.FIRE: (
        "пожар", "yong'in", "yong‘in", "o't o'chir", "o‘t o‘chir", "fire", "alanga",
    ),
    NewsCategory.ROAD: (
        "дтп", "авария", "столкновение", "наезд", "yo'l-transport", "yo‘l-transport",
        "halokat", "тrafik halokat", "транспортная авария", "avariya yo'l",
    ),
    NewsCategory.PUBLIC_ORDER: (
        "краж", "ограблен", "украл", "вандал", "драка", "беспорядк",
        "o'g'irlik", "талончилик", "взлом", "hujum", "нападен",
        "убий", "o'lim", "ўлим", "yaral", "qo'lga olingan", "qo‘lga olingan",
    ),
    NewsCategory.INFRASTRUCTURE: (
        "коммунальн", "прорыв", "труб", "uzilish", "электроснабжен",
        "водоснабжен", "водопровод", "дорога разруш", "дороги разруш", "asfalt yo'l",
        "gaz quvur", "kabellar uzilish", "kabel uzilish", "truba yorildi",
        "без электричества", "отключили электр", "блэкаут", "авария на электростанц",
    ),
    NewsCategory.UNSAFE_AREA: (
        "оползень", "обрушен", "просадк", "yer qulash", "xavfli hudud", "вымоина",
        "jarlov", "tushib qoldi", "qulab tush",
    ),
    NewsCategory.NATURAL_DISASTER: (
        "землетряс", "сель", "наводнен", "ураган", "стихийн", "zilzila", "tabiiy ofat",
        "qurilish qulash",
    ),
}


# Short ambiguous stems matched only on word boundaries.
BOUNDARY_KEYWORDS: dict[NewsCategory, tuple[str, ...]] = {
    NewsCategory.PUBLIC_ORDER: ("убийство", "убит", "зарезал", "зарезан", "взрыв", "портлаш", "portlash"),
    NewsCategory.INFRASTRUCTURE: ("blackout", "электричество отключ", "газоснабжен"),
}

# Hand aliases -> geoBoundaries shapeName (lowercase alias : shapeName).
EXTRA_ALIASES: dict[str, str] = {
    # Tashkent districts (uz latin/cyrillic + ru)
    "yunusabad": "Yunusabad", "yunusobod": "Yunusabad", "юнусабад": "Yunusabad", "юнусобод": "Yunusabad",
    "chilanzer": "Chilanzar", "chilonozor": "Chilanzar", "чиланзар": "Chilanzar", "чилонозор": "Chilanzar",
    "mirabad": "Mirabad", "мирабад": "Mirabad",
    "mirzo ulugbek": "Mirzo Ulugbek", "mirzo ulug'bek": "Mirzo Ulugbek", "мирзо улугбек": "Mirzo Ulugbek",
    "sergeli": "Sergeli", "сергели": "Sergeli",
    "shaykhantokhur": "Shaykhantokhur", "shayxontohur": "Shaykhantokhur",
    "шайхантахур": "Shaykhantokhur", "шайхонтохур": "Shaykhantokhur",
    "uchtepa": "Uchtepa", "учтепа": "Uchtepa", "учтёпа": "Uchtepa",
    "yashnobod": "Yashnobod", "yashnabad": "Yashnobod", "яшнобод": "Yashnobod",
    "bektemir": "Bektemir", "бектемир": "Bektemir",
    "yakkasaray": "Yakkasaray", "yakkasarai": "Yakkasaray", "яккасарай": "Yakkasaray",
    "almazar": "Almazar", "olmazor": "Almazor", "алмазар": "Almazor", "олмазор": "Almazor",
    "toshkent shahri": "Tashkent", "город ташкент": "Tashkent", "городе ташкент": "Tashkent",
    # Major cities RU/UZ aliases
    "samarkand": "Samarkand", "самарканд": "Samarkand",
    "bukhara": "Bukhara", "бухара": "Bukhara",
    "fergana": "Fergana", "фергана": "Fergana",
    "andijan": "Andijan", "андижан": "Andijan",
    "namangan": "Namangan", "наманган": "Namangan",
    "nukus": "Nukus", "нукус": "Nukus",
    "urgench": "Urgench", "urgench city": "Urgench city", "ургенч": "Urgench",
    "kokand": "Kokand", "коканд": "Kokand",
    "margilan": "Margilan", "маргилан": "Margilan",
    "chirchiq": "Chirchiq", "chirchiq city": "Chirchiq city", "чирчик": "Chirchiq",
    "angren": "Angren", "angren city": "Angren city", "ангрен": "Angren",
    "almalyk": "Almalyk", "almalyk city": "Almalyk city", "алмалык": "Almalyk",
    "bekabad": "Bekabad", "bekabad city": "Bekabad city", "бекабад": "Bekabad",
    "navoi": "Navoi", "навоий": "Navoi",
    "jizzax": "Jizzax", "jizzax city": "Jizzax city", "джизак": "Jizzax",
    "gulistan": "Gulistan", "gulistan city": "Gulistan city", "гулистан": "Gulistan",
    "termez": "Termez", "termez city": "Termez city", "термез": "Termez",
    "karshi": "Karshi", "karshi city": "Karshi city", "карши": "Karshi",
    "khiva": "Khiva", "хива": "Khiva",
    "shahrisabz": "Shahrisabz", "shakhrisabz": "Shahrisabz", "шахрисабз": "Shahrisabz",
    "navoiy viloyati": "Navoi",
    "в ташкенте": "Tashkent", "в ташкенте ": "Tashkent", "toshkentda": "Tashkent",
    "to'shkentda": "Tashkent", "ташкентда": "Tashkent", "ташкентдаги": "Tashkent",
}

STOPWORDS = re.compile(r"[^\wа-яА-ЯёЁғҒқҚҳҲўЎчЧшШщЩэЭюЮяЯ]+", re.UNICODE)
WORD = re.compile(r"[\wа-яА-ЯёЁғҒқҚҳҲўЎчЧшШщЩэЭюЮяЯ]+", re.UNICODE)


def _text(el: ET.Element | None) -> str:
    if el is None:
        return ""
    return unescape("".join(el.itertext())).strip()


def _parse_date(raw: str) -> datetime | None:
    try:
        dt = parsedate_to_datetime(raw)
        return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
    except Exception:
        return None


def _fetch_feed(client: httpx.Client, name: str, url: str, reliability: SourceReliability):
    try:
        r = client.get(url, timeout=15, follow_redirects=True)
        r.raise_for_status()
    except Exception as e:
        print(f"  ! {name}: fetch failed: {e}", file=sys.stderr)
        return []
    try:
        root = ET.fromstring(r.content)
    except ET.ParseError as e:
        print(f"  ! {name}: bad XML: {e}", file=sys.stderr)
        return []
    items = []
    for it in root.iter("item"):
        title = _text(it.find("title"))
        link = _text(it.find("link")) or _text(it.find("guid"))
        desc = _text(it.find("description"))
        when = _parse_date(_text(it.find("pubDate"))) or _parse_date(_text(it.find("dc:date"))) or datetime.now(timezone.utc)
        items.append({
            "title": title[:500], "url": link[:1000] or None, "desc": desc[:2000],
            "when": when, "source": name, "reliability": reliability,
        })
    return items


def _norm(s: str) -> str:
    return STOPWORDS.sub(" ", s.lower()).strip()


def _classify(text: str) -> NewsCategory | None:
    """Return category if text describes a safety incident, else None."""
    low = text.lower()
    words = set(w.lower() for w in WORD.findall(low))
    for cat, kws in SAFETY_KEYWORDS.items():
        if any(k in low for k in kws):
            return cat
    for cat, kws in BOUNDARY_KEYWORDS.items():
        if any(k in words for k in kws):
            return cat
    return None


def _district_index() -> dict[str, dict]:
    """alias(lowercase) -> feature, built once from geoBoundaries + extras."""
    idx: dict[str, dict] = {}
    for d in geo_data.districts():
        p = d["properties"]
        name = p["shapeName"]
        idx.setdefault(_norm(name), d)
        idx.setdefault(name.lower().replace("'", ""), d)
    for alias, shape_name in EXTRA_ALIASES.items():
        feat = next((d for d in geo_data.districts() if d["properties"]["shapeName"] == shape_name), None)
        if feat:
            idx[alias] = feat
    return idx


_DISTRICTS: dict[str, dict] | None = None


def _match_district(text: str) -> tuple[str | None, float | None, float | None]:
    """Return (shapeID, lat, lon) for the first matched district."""
    global _DISTRICTS
    if _DISTRICTS is None:
        _DISTRICTS = _district_index()
    low = " " + _norm(text) + " "
    # longest aliases first so 'mirzo ulugbek' beats 'mirzo'
    for alias in sorted(_DISTRICTS, key=len, reverse=True):
        needle = " " + alias + " "
        if needle in low or (" " + alias) in low:
            feat = _DISTRICTS[alias]
            p = feat["properties"]
            c = _centroid(feat.get("geometry"))
            return p["shapeID"], (c[1] if c else None), (c[0] if c else None)
    return None, None, None


def _centroid(geometry: dict | None) -> tuple[float, float] | None:
    """(lon, lat) centroid estimate from exterior ring samples."""
    if not geometry:
        return None
    coords = geometry.get("coordinates") or []
    pts: list[tuple[float, float]] = []
    gtype = geometry.get("type")
    polys = coords if gtype == "MultiPolygon" else [coords]
    for poly in polys:
        ring = poly[0] if poly else []
        step = max(1, len(ring) // 50)
        pts.extend((c[0], c[1]) for c in ring[::step])
    if not pts:
        return None
    return sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts)


def _dedupe_hash(title: str, source_url: str | None, occurred_at: datetime) -> str:
    raw = f"{title.strip().lower()}|{(source_url or '').strip().lower()}|{occurred_at.date()}"
    return hashlib.sha256(raw.encode()).hexdigest()


def run_fetch(db, verify: bool = False, limit: int = 30) -> dict:
    """Fetch RSS feeds and store matching items. Returns stats dict.

     Used by the CLI (`python -m app.scripts.fetch_news`) and the admin
    endpoint POST /admin/news/fetch.
    """
    all_items = []
    with httpx.Client(headers={"User-Agent": "SafeZoneAI-newsbot/1.0"}) as client:
        for name, url, rel in FEEDS:
            items = _fetch_feed(client, name, url, rel)
            print(f"  {name}: {len(items)} items")
            all_items.extend(items)

    kept = skipped_loc = skipped_safety = 0
    for it in all_items:
        if kept >= limit:
            break
        text = f"{it['title']} {it['desc']}"
        category = _classify(text)
        if category is None:
            skipped_safety += 1
            continue
        district_id, lat, lon = _match_district(text)
        if district_id is None:
            skipped_loc += 1
            continue
        h = _dedupe_hash(it["title"], it["url"], it["when"])
        exists = db.execute(select(NewsEvent.id).where(NewsEvent.dedupe_hash == h)).first()
        if exists:
            continue
        desc = it["desc"] or None
        is_safety, ai_cat, ai_conf, ai_summary = classify_news(it["title"], desc or "")
        db.add(NewsEvent(
            title=it["title"], description=desc,
            source_name=it["source"], source_url=it["url"],
            source_reliability=it["reliability"],
            category=category, occurred_at=it["when"],
            latitude=lat, longitude=lon, district_id=district_id,
            status=(NewsStatus.VERIFIED if verify
                    else (NewsStatus.PENDING_REVIEW if is_safety else NewsStatus.RAW)),
            source_type=SourceType.EXTERNAL,
            ai_is_safety=is_safety, ai_category=ai_cat,
            ai_confidence=ai_conf, ai_summary=ai_summary,
            dedupe_hash=h,
        ))
        kept += 1
    db.commit()
    stats = {
        "inserted": kept,
        "skipped_non_safety": skipped_safety,
        "skipped_no_district": skipped_loc,
        "fetched": len(all_items),
        "verified": verify,
    }
    print(f"Inserted {kept} news items "
          f"({skipped_safety} non-safety, {skipped_loc} outside known districts skipped)")
    return stats


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--verify", action="store_true", help="mark new items VERIFIED (skip moderation)")
    ap.add_argument("--limit", type=int, default=30, help="max items kept per run")
    args = ap.parse_args()

    db = SessionLocal()
    try:
        run_fetch(db, verify=args.verify, limit=args.limit)
    finally:
        db.close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
