import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { useEffect, useRef } from "react";
import type { LatLng } from "@/data/types";

// Mapa leve (Leaflet + OpenStreetMap). O provedor de mapa é configurável por VITE_MAP_TILE_URL.
const TILE_URL = import.meta.env.VITE_MAP_TILE_URL || "https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png";
const TILE_ATTR = import.meta.env.VITE_MAP_TILE_ATTRIBUTION ||
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>';

export type MapMarker = {
  id: string;
  pos: LatLng;
  kind: "restaurant" | "courier" | "dest";
  color?: string;
  label?: string;      // iniciais (entregador) ou código (destino)
  title?: string;      // texto do balão ao passar o mouse
  dim?: boolean;
  heading?: number | null;
};
export type MapLine = { id: string; points: LatLng[]; color: string; dashed?: boolean };

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

function icon(m: MapMarker) {
  if (m.kind === "restaurant") {
    return L.divIcon({
      className: "", iconSize: [36, 36], iconAnchor: [18, 18],
      html: `<div class="fm-pin-home" aria-label="Restaurante"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/></svg></div>`,
    });
  }
  if (m.kind === "dest") {
    return L.divIcon({
      className: "", iconSize: [30, 38], iconAnchor: [15, 36],
      html: `<div class="fm-pin-dest" style="--c:${m.color ?? "#121110"}"><span>${esc(m.label ?? "")}</span></div>`,
    });
  }
  const arrow = m.heading != null && !m.dim ? `<i class="fm-heading" style="transform:rotate(${Math.round(m.heading)}deg)"></i>` : "";
  return L.divIcon({
    className: "", iconSize: [40, 40], iconAnchor: [20, 20],
    html: `<div class="fm-pin-courier${m.dim ? " is-dim" : ""}" style="--c:${m.color ?? "#121110"}">${arrow}<span>${esc(m.label ?? "")}</span></div>`,
  });
}

export function LiveMap({ markers, lines = [], className = "", fitKey, onMapClick, center }: {
  markers: MapMarker[];
  lines?: MapLine[];
  className?: string;
  fitKey?: string;            // muda quando o enquadramento deve ser refeito
  onMapClick?: (p: LatLng) => void;
  center?: LatLng | null;
}) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const markerRefs = useRef(new Map<string, L.Marker>());
  const clickRef = useRef(onMapClick);
  clickRef.current = onMapClick;

  useEffect(() => {
    if (!el.current) return;
    const m = L.map(el.current, { zoomControl: true, attributionControl: true }).setView(center ?? [-23.5587, -46.6608], 14);
    L.tileLayer(TILE_URL, { attribution: TILE_ATTR, maxZoom: 19, subdomains: "abcd" }).addTo(m);
    layer.current = L.layerGroup().addTo(m);
    m.on("click", (e: L.LeafletMouseEvent) => clickRef.current?.([e.latlng.lat, e.latlng.lng]));
    map.current = m;
    const ro = new ResizeObserver(() => m.invalidateSize());
    ro.observe(el.current);
    const refs = markerRefs.current;
    return () => {
      ro.disconnect();
      m.remove();
      map.current = null;
      refs.clear();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // marcadores: atualiza posição sem recriar (movimento suave com transição CSS)
  useEffect(() => {
    const m = map.current, g = layer.current;
    if (!m || !g) return;
    const seen = new Set<string>();
    for (const mk of markers) {
      seen.add(mk.id);
      const key = `${mk.kind}|${mk.color}|${mk.label}|${mk.dim}|${Math.round(mk.heading ?? -1)}`;
      let ref = markerRefs.current.get(mk.id);
      if (!ref) {
        ref = L.marker(mk.pos, { icon: icon(mk), keyboard: false, zIndexOffset: mk.kind === "courier" ? 1000 : 0 }).addTo(g);
        (ref as L.Marker & { _k?: string })._k = key;
        markerRefs.current.set(mk.id, ref);
      } else {
        ref.setLatLng(mk.pos);
        if ((ref as L.Marker & { _k?: string })._k !== key) {
          ref.setIcon(icon(mk));
          (ref as L.Marker & { _k?: string })._k = key;
        }
      }
      if (mk.title) ref.bindTooltip(mk.title, { direction: "top", offset: [0, -18] });
    }
    for (const [id, ref] of markerRefs.current) if (!seen.has(id)) { ref.remove(); markerRefs.current.delete(id); }
  }, [markers]);

  // linhas (rastro do entregador e rota prevista)
  const lineLayer = useRef<L.LayerGroup | null>(null);
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    lineLayer.current?.remove();
    const g = L.layerGroup();
    for (const ln of lines) {
      if (ln.points.length < 2) continue;
      L.polyline(ln.points, { color: "#ffffff", weight: 6, opacity: 0.9 }).addTo(g); // contorno p/ separar do mapa
      L.polyline(ln.points, { color: ln.color, weight: 3, opacity: ln.dashed ? 0.7 : 1, dashArray: ln.dashed ? "2 7" : undefined, lineCap: "round" }).addTo(g);
    }
    g.addTo(m);
    lineLayer.current = g;
  }, [lines]);

  // enquadra todos os pontos quando fitKey muda
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const pts = markers.map((x) => x.pos);
    if (pts.length === 1) m.setView(pts[0], 15);
    else if (pts.length > 1) m.fitBounds(L.latLngBounds(pts), { padding: [48, 48], maxZoom: 16 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitKey]);

  return <div ref={el} className={`fm-map ${onMapClick ? "cursor-crosshair" : ""} ${className}`} />;
}
