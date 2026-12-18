"""Geospatial helpers — pure-Python point-in-polygon over GeoJSON.

We intentionally avoid a PostGIS/GeoAlchemy2 dependency: mahalla volumes are
small (hundreds of polygons) and ray-casting is fast enough. Geometry is stored
as GeoJSON (Polygon or MultiPolygon) in the `geometry` JSON column.
"""
from __future__ import annotations


def _in_ring(x: float, y: float, ring: list) -> bool:
    """Ray-casting point-in-polygon for a single linear ring [[lon,lat],...]."""
    inside = False
    n = len(ring)
    j = n - 1
    for i in range(n):
        xi, yi = ring[i][0], ring[i][1]
        xj, yj = ring[j][0], ring[j][1]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi:
            inside = not inside
        j = i
    return inside


def _in_polygon(x: float, y: float, coords: list) -> bool:
    """Polygon coords: [exterior_ring, hole1, ...]."""
    if not coords or not _in_ring(x, y, coords[0]):
        return False
    # inside a hole => outside the polygon
    for hole in coords[1:]:
        if _in_ring(x, y, hole):
            return False
    return True


def point_in_geometry(lat: float, lon: float, geometry: dict | None) -> bool:
    """True if (lat, lon) falls inside a GeoJSON Polygon/MultiPolygon.

    GeoJSON coordinates are [longitude, latitude].
    """
    if not geometry:
        return False
    gtype = geometry.get("type")
    coords = geometry.get("coordinates") or []
    if gtype == "Polygon":
        return _in_polygon(lon, lat, coords)
    if gtype == "MultiPolygon":
        return any(_in_polygon(lon, lat, poly) for poly in coords)
    return False


def geometry_bbox(geometry: dict | None) -> tuple[float, float, float, float] | None:
    """(min_lon, min_lat, max_lon, max_lat) for quick rejection."""
    if not geometry:
        return None
    coords = geometry.get("coordinates") or []

    def walk(c):
        if isinstance(c[0], (int, float)):
            yield c[0], c[1]
        else:
            for sub in c:
                yield from walk(sub)

    pts = list(walk(coords))
    if not pts:
        return None
    lons = [p[0] for p in pts]
    lats = [p[1] for p in pts]
    return min(lons), min(lats), max(lons), max(lats)


def point_in_geometry_fast(lat: float, lon: float, geometry: dict | None) -> bool:
    bbox = geometry_bbox(geometry)
    if bbox and not (bbox[0] <= lon <= bbox[2] and bbox[1] <= lat <= bbox[3]):
        return False
    return point_in_geometry(lat, lon, geometry)
