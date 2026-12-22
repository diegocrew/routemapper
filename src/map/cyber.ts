import { useEffect, useMemo, useState } from "react";
import { Popup, type GeoJSONSource, type Map as MLMap } from "maplibre-gl";

export interface CyberReport {
  city: string;
  coordinates: number[];
  date: string;
  title: string;
  url: string;
  basis: string;
}

export const CYBER_COLOR = "#f472ff";
export const CYBER_LAYER = "rm-cyber";

export function recentReports(archive: CyberReport[], days: number, now: number) {
  const cutoff = days === 0 ? -Infinity : now - days * 86400000;
  return archive.filter(({ date }) => {
    const time = Date.parse(date);
    return time >= cutoff && time <= now;
  });
}

export function useCyberReports() {
  const [visible, setVisible] = useState(true);
  const [days, setDays] = useState(7);
  const [archive, setArchive] = useState<CyberReport[]>();
  const [failed, setFailed] = useState(false);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    import("../data/cyberReports.json").then(({ default: data }) => setArchive(data)).catch((error) => {
      console.error("Cyber report archive unavailable", error);
      setFailed(true);
    });
  }, []);
  const reports = useMemo(() => visible && archive ? recentReports(archive, days, now) : [], [archive, days, now, visible]);
  useEffect(() => {
    // The archive is newest first. Only redraw when a report actually ages out.
    const oldest = reports.at(-1);
    if (!days || !oldest) return;
    const expires = Date.parse(oldest.date) + days * 86400000 + 1;
    const timer = window.setTimeout(() => setNow(Date.now()), Math.min(2147483647, expires - Date.now()));
    return () => window.clearTimeout(timer);
  }, [reports, days]);
  return { visible, setVisible, days, setDays, reports, status: failed ? "Unavailable" : archive ? reports.length : "Loading" };
}

export function addCyberLayer(map: MLMap) {
  const source = map.addSource(CYBER_LAYER, {
    type: "geojson", data: { type: "FeatureCollection", features: [] },
  }).getSource<GeoJSONSource>(CYBER_LAYER);
  map.addLayer({
    id: CYBER_LAYER, type: "circle", source: CYBER_LAYER,
    paint: {
      "circle-color": CYBER_COLOR, "circle-opacity": 0.82,
      "circle-radius": ["interpolate", ["linear"], ["get", "count"], 1, 6, 10, 13, 100, 22],
      "circle-stroke-color": CYBER_COLOR, "circle-stroke-width": 5, "circle-stroke-opacity": 0.25,
    },
  });
  const popup = new Popup({ offset: 12 });
  const groups = new Map<string, CyberReport[]>();
  map.on("mouseenter", CYBER_LAYER, () => { map.getCanvas().style.cursor = "pointer"; });
  map.on("mouseleave", CYBER_LAYER, () => { map.getCanvas().style.cursor = ""; });
  map.on("click", CYBER_LAYER, (event) => {
    const reports = groups.get(event.features?.[0]?.properties?.key);
    if (!reports) return;
    const content = document.createElement("div");
    content.className = "cyber-reports";
    content.textContent = `${reports[0].city} · ${reports.length} cyber report${reports.length === 1 ? "" : "s"}`;
    for (const report of reports) {
      const link = document.createElement("a");
      link.href = report.url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = `${report.date.slice(0, 10)} · ${report.basis}\n${report.title} (${link.hostname})`;
      content.append(link);
    }
    popup.setLngLat(event.lngLat).setDOMContent(content).addTo(map);
  });
  return (reports: CyberReport[]) => {
    popup.remove();
    groups.clear();
    for (const report of reports) {
      const key = report.coordinates.join(",");
      const group = groups.get(key);
      if (group) group.push(report);
      else groups.set(key, [report]);
    }
    source?.setData({
      type: "FeatureCollection",
      features: Array.from(groups, ([key, group]) => ({
        type: "Feature",
        geometry: { type: "Point", coordinates: group[0].coordinates },
        properties: { key, count: group.length },
      })),
    });
  };
}
