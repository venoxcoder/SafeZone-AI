"""Administrative boundary dataset (regions ADM1 + districts ADM2).

Source: geoBoundaries (William & Mary geoLab) —
  ADM1: Open Data Commons ODbL 1.0, derived from OpenStreetMap (Wambacher)
  ADM2: CC BY 3.0 IGO, OCHA ROCCA human-data dataset
Files live in app/geo/*.geojson and are committed to the repo so they are
available in every deployment without network access.
"""
from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path

from app.services.geo import geometry_bbox, point_in_geometry_fast

GEO_DIR = Path(__file__).resolve().parent.parent / "geo"


@lru_cache(maxsize=1)
def _load(name: str) -> dict:
    with open(GEO_DIR / name, encoding="utf-8") as f:
        return json.load(f)


@lru_cache(maxsize=1)
def regions() -> list[dict]:
    return _load("regions.geojson")["features"]


@lru_cache(maxsize=1)
def districts() -> list[dict]:
    feats = _load("districts.geojson")["features"]
    # Inject parent region name: sample points of each district polygon and
    # take a majority vote against the ADM1 regions.
    regs = regions()
    for f in feats:
        f["properties"]["region"] = _region_for_feature(f, regs)
    return feats


def _ring_points(geometry: dict, limit: int = 24) -> list[tuple[float, float]]:
    """Sample (lon, lat) points along the exterior ring(s)."""
    coords = geometry.get("coordinates") or []
    gtype = geometry.get("type")
    polys = coords if gtype == "MultiPolygon" else [coords]
    pts: list[tuple[float, float]] = []
    for poly in polys:
        ring = poly[0] if poly else []
        step = max(1, len(ring) // limit)
        pts.extend((c[0], c[1]) for c in ring[::step])
        if len(pts) >= limit:
            break
    return pts[:limit]


def _region_for_feature(feature: dict, regs: list[dict]) -> str | None:
    votes: dict[str, int] = {}
    for lon, lat in _ring_points(feature.get("geometry") or {}):
        for r in regs:
            if point_in_geometry_fast(lat, lon, r.get("geometry")):
                name = r["properties"].get("shapeName")
                votes[name] = votes.get(name, 0) + 1
                break
    if not votes:
        return None
    return max(votes.items(), key=lambda kv: kv[1])[0]


def locate(lat: float, lon: float) -> dict:
    """Resolve (lat, lon) to region + district feature summaries."""
    region_feat = next(
        (r for r in regions() if point_in_geometry_fast(lat, lon, r.get("geometry"))),
        None,
    )
    district_feat = next(
        (d for d in districts() if point_in_geometry_fast(lat, lon, d.get("geometry"))),
        None,
    )
    return {
        "region": _summary(region_feat, "ADM1") if region_feat else None,
        "district": _summary(district_feat, "ADM2") if district_feat else None,
    }


def _summary(feature: dict | None, level: str) -> dict | None:
    if feature is None:
        return None
    p = feature["properties"]
    return {
        "id": p.get("shapeID"),
        "name": p.get("shapeName"),
        "level": level,
        "region": p.get("region"),
        "iso": p.get("shapeISO") or None,
    }


def find_district(feature_id: str) -> dict | None:
    return next((d for d in districts() if d["properties"].get("shapeID") == feature_id), None)


def find_region(feature_id: str) -> dict | None:
    return next((r for r in regions() if r["properties"].get("shapeID") == feature_id), None)


def reports_in_feature(db_reports_with_coords, feature: dict) -> list:
    """Filter report rows (objects with .latitude/.longitude) inside a feature."""
    geom = feature.get("geometry")
    return [r for r in db_reports_with_coords if point_in_geometry_fast(r.latitude, r.longitude, geom)]
