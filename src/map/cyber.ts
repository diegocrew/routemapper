import { useEffect, useMemo, useState } from "react";
import { Popup, type GeoJSONSource, type Map as MLMap } from "maplibre-gl";

interface CyberSource {
  date: string;
  title: string;
  url: string;
}

export interface CyberReport extends CyberSource {
  city: string;
  coordinates: number[];
  basis: string;
  organization?: string;
  additionalSources?: CyberSource[];
}

export const CYBER_LAYER = "rm-cyber";
export const cyberIcon = [
  { fill: "#ffb4a6", path: "M14 3Q16 -1 18 3L31 27Q33 31 28 31H4Q-1 31 1 27Z" },
  { fill: "#ff3939", path: "M15 4Q16 2 17 4L30 27Q31 29.5 28 29.5H4Q1 29.5 2 27Z" },
  { fill: "#08090c", path: "M12 14L13.5 9L16 10L18.5 9L20 14ZM9 15H23L24 17H8Z" },
  { fill: "#08090c", path: "M10.5 18H21.5L20 24L16 27L12 24ZM6 28L8 24L11 23L14 28ZM18 28L21 23L24 24L26 28Z" },
  { fill: "#fff", path: "M12 19L15.5 20Q13 23 12 19ZM20 19L16.5 20Q19 23 20 19Z" },
];

function markerImage() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 96;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Could not draw cyber incident marker");
  context.scale(3, 3);
  for (const { fill, path } of cyberIcon) {
    context.fillStyle = fill;
    context.fill(new Path2D(path));
  }
  return context.getImageData(0, 0, canvas.width, canvas.height);
}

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
  map.addImage(CYBER_LAYER, markerImage(), { pixelRatio: 3 });
  const source = map.addSource(CYBER_LAYER, {
    type: "geojson", data: { type: "FeatureCollection", features: [] },
  }).getSource<GeoJSONSource>(CYBER_LAYER);
  map.addLayer({
    id: CYBER_LAYER, type: "symbol", source: CYBER_LAYER,
    layout: {
      "icon-image": CYBER_LAYER,
      "icon-size": ["interpolate", ["linear"], ["get", "count"], 1, 0.75, 10, 1.125, 100, 1.6875],
      "icon-overlap": "always",
      "icon-ignore-placement": true,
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
    content.textContent = `${reports[0].city} · ${reports.length} reported incident${reports.length === 1 ? "" : "s"}`;
    for (const report of reports) {
      const entry = document.createElement("details");
      const summary = document.createElement("summary");
      const sources = [report, ...(report.additionalSources ?? [])];
      summary.textContent = `${report.organization ?? report.title} · ${sources.length} source${sources.length === 1 ? "" : "s"}\n${report.date.slice(0, 10)} · ${report.basis}`;
      entry.append(summary);
      if (report.organization) entry.append(report.title);
      for (const source of sources) {
        const link = document.createElement("a");
        link.href = source.url;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.textContent = link.hostname.replace(/^www\./, "");
        link.title = source.title;
        entry.append(link);
      }
      content.append(entry);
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
