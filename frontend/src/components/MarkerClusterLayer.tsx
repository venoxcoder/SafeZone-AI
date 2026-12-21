import { useEffect } from "react";
import { useMap } from "react-leaflet";
import L from "leaflet";
import "leaflet.markercluster";
import "leaflet.markercluster/dist/MarkerCluster.css";
import "leaflet.markercluster/dist/MarkerCluster.Default.css";

export interface ClusterPoint {
  id: string;
  lat: number;
  lon: number;
  color: string;
  onClick: () => void;
}

const dotIcon = (color: string) => L.divIcon({
  className: "",
  html: `<div style="width:14px;height:14px;border-radius:50%;background:${color};border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.45)"></div>`,
  iconSize: [14, 14],
  iconAnchor: [7, 7],
});

/** Groups many point markers into zoom-aware clusters (leaflet.markercluster). */
export function MarkerClusterLayer({ points }: { points: ClusterPoint[] }) {
  const map = useMap();

  useEffect(() => {
    const group = L.markerClusterGroup({
      chunkedLoading: true,
      maxClusterRadius: 48,
      iconCreateFunction: (cl) =>
        L.divIcon({
          html: `<div style="background:#1677ff;color:#fff;border-radius:9999px;min-width:30px;height:30px;display:flex;align-items:center;justify-content:center;font:600 12px Inter,sans-serif;border:2px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.4)">${cl.getChildCount()}</div>`,
          className: "",
          iconSize: L.point(30, 30),
        }),
    });
    points.forEach((p) => {
      L.marker([p.lat, p.lon], { icon: dotIcon(p.color) })
        .on("click", p.onClick)
        .addTo(group);
    });
    map.addLayer(group);
    return () => { map.removeLayer(group); };
  }, [map, points]);

  return null;
}
