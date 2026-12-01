/**
 * The rental guide's map (Leaflet, loaded after the page): office-time jams
 * on the corridors and choke points at the chosen hour, the metro as it runs
 * on the chosen date (upcoming lines dashed), gated societies, area rents set
 * in the CRM, the visitor's offices and — once they ask — their commute
 * colour wash and the best areas numbered.
 */
import { useEffect, useMemo, useState } from "react";
import { CircleMarker, ImageOverlay, MapContainer, Marker, Polyline, Popup, TileLayer, Tooltip, useMap, useMapEvents } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { chokeLoad, corridorLoad } from "../../lib/guide/engine";
import { PERSON_COLORS, inrShort, rentFor } from "../../lib/guide/plan";
import { BASEMAP } from "../../lib/guide/cities";

const jamColor = (load) => (load >= 0.75 ? "#16A34A" : load >= 0.55 ? "#EAB308" : load >= 0.4 ? "#F97316" : "#DC2626");
export const JAM_LEGEND = [["#16A34A", "Moving"], ["#EAB308", "Slow"], ["#F97316", "Crawling"], ["#DC2626", "Jammed"]];

const chokeIcon = (on) => L.divIcon({ className: "", html: `<div class="rg-choke${on ? " is-on" : ""}"></div>`, iconSize: [16, 16], iconAnchor: [8, 8] });
const officeIcon = (color, letter) => L.divIcon({
  className: "", html: `<div class="rg-office" style="background:${color}"><span>${letter}</span></div>`, iconSize: [30, 30], iconAnchor: [15, 30],
});
// Sits just above the area's name label, not on it.
const badgeIcon = (n) => L.divIcon({ className: "", html: `<div class="rg-badge">${n}</div>`, iconSize: [28, 28], iconAnchor: [14, 40] });
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const labelIcon = (name, rent) => L.divIcon({
  className: "", html: `<div class="rg-arealabel">${esc(name)}${rent ? `<small>${esc(rent)}</small>` : ""}</div>`, iconSize: [0, 0],
});

function useZoom() {
  const map = useMap();
  const [z, setZ] = useState(map.getZoom());
  useMapEvents({ zoomend: () => setZ(map.getZoom()) });
  return z;
}

function Picker({ on, onPick }) {
  useMapEvents({ click: (e) => { if (on) onPick(e.latlng.lat, e.latlng.lng); } });
  return null;
}

/** Fly to what matters when it changes: the offices, then the best area. */
function Framer({ offices, focus }) {
  const map = useMap();
  const key = offices.map((o) => `${o.lat},${o.lng}`).join("|");
  useEffect(() => {
    if (!offices.length) return;
    if (offices.length === 1) map.flyTo([offices[0].lat, offices[0].lng], Math.max(map.getZoom(), 12), { duration: 0.6 });
    else map.flyToBounds(L.latLngBounds(offices.map((o) => [o.lat, o.lng])).pad(0.45), { duration: 0.6 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  useEffect(() => {
    if (focus) map.flyTo([focus.lat, focus.lng], Math.max(map.getZoom(), 13), { duration: 0.6 });
  }, [focus, map]);
  return null;
}

/** Leaflet measures itself once; tell it when its box changes size. */
function Resizer() {
  const map = useMap();
  useEffect(() => {
    const el = map.getContainer();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => map.invalidateSize()) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  }, [map]);
  return null;
}

function Societies({ list }) {
  const z = useZoom();
  if (!list?.length || z < 12) return null;
  return list.map(([name, lat, lng, code], i) => {
    if (!code && z < 14) return null;
    return (
      <CircleMarker key={`${i}-${name}`} center={[lat, lng]} radius={code ? (z >= 14 ? 6 : 4.5) : 3}
        pathOptions={{ color: "#fff", weight: code ? 1.5 : 0.8, fillColor: code ? "#0E7C68" : "#94A3B8", fillOpacity: code ? 0.95 : 0.8 }}>
        <Popup>
          <div className="rg-pop">
            <b>{name}</b>
            {code ? <a href={`/find/societies/${encodeURIComponent(code)}`}>See the society →</a> : <span>Gated society</span>}
          </div>
        </Popup>
      </CircleMarker>
    );
  });
}

function AreaLabels({ areas, rents, bhk }) {
  const z = useZoom();
  if (z < 12) return null;
  return areas.map((a) => {
    const r = rentFor(rents, a.label);
    const v = r?.[bhk] || r?.r2 || r?.r1 || r?.r3;
    const kind = r?.[bhk] ? bhk : r?.r2 ? "r2" : r?.r1 ? "r1" : "r3";
    const rent = v ? `${kind === "r1" ? "1" : kind === "r3" ? "3" : "2"} BHK ${inrShort(v)}` : "";
    return <Marker key={a.key} position={[a.lat, a.lng]} icon={labelIcon(a.label, rent)} interactive={false} />;
  });
}

export default function GuideMap({
  guide, settings, shapes, hour, when, layers, societies, rents, areas, heat, grid, people, ranked, focus, picking, onPick, bhk = "r2",
}) {
  const offices = useMemo(() => people.map((p, i) => (p.office ? {
    lat: p.office.lat, lng: p.office.lng, name: p.office.label, who: p.label,
    color: PERSON_COLORS[i % PERSON_COLORS.length], letter: (p.label || "?").trim()[0]?.toUpperCase() || "?",
  } : null)).filter(Boolean), [people]);
  const roads = settings?.roads || [];
  const lines = settings?.metro || [];
  const chokes = settings?.chokes || [];
  return (
    <MapContainer center={guide.centre} zoom={typeof window !== "undefined" && window.innerWidth > 900 ? guide.zoom + 1 : guide.zoom} minZoom={10} maxZoom={17} preferCanvas zoomControl attributionControl
      style={{ width: "100%", height: "100%" }} scrollWheelZoom>
      <TileLayer url={BASEMAP.url} attribution={BASEMAP.attribution} maxNativeZoom={BASEMAP.maxZoom} />
      <Resizer />
      <Picker on={Boolean(picking)} onPick={onPick} />
      <Framer offices={offices} focus={focus} />

      {heat && grid && <ImageOverlay url={heat} bounds={[[grid.s, grid.w], [grid.n, grid.e]]} opacity={0.85} className="rg-heat" zIndex={250} />}

      {layers.jams && shapes && roads.map((r) => {
        if (r.off) return null;
        const color = jamColor(corridorLoad(r, hour));
        return (shapes.corridors[r.key] || []).map((pts, i) => (
          <Polyline key={`${r.key}-${i}`} positions={pts} pathOptions={{ color, weight: 5, opacity: 0.85, lineCap: "round" }}>
            {i === 0 && <Tooltip sticky>{r.name}</Tooltip>}
          </Polyline>
        ));
      })}

      {layers.metro && lines.map((l) => {
        const open = l.status === "open" || (when && l.opens && l.opens <= when);
        const pts = l.stations.map(([, lat, lng]) => [lat, lng]);
        return (
          <Polyline key={l.key} positions={pts}
            pathOptions={{ color: l.color, weight: open ? 5 : 4, opacity: open ? 0.95 : 0.55, dashArray: open ? null : "2 9", lineCap: "round" }}>
            <Tooltip sticky>{l.name}{open ? "" : ` — expected ${l.opens || "later"}`}</Tooltip>
          </Polyline>
        );
      })}
      {layers.metro && lines.flatMap((l) => {
        const open = l.status === "open" || (when && l.opens && l.opens <= when);
        return l.stations.map(([name, lat, lng], i) => (
          <CircleMarker key={`${l.key}-${i}`} center={[lat, lng]} radius={3.5}
            pathOptions={{ color: l.color, weight: 2, fillColor: "#fff", fillOpacity: open ? 1 : 0.7, opacity: open ? 1 : 0.6 }}>
            <Tooltip>{name} · {l.name}{open ? "" : ` (expected ${l.opens || "later"})`}</Tooltip>
          </CircleMarker>
        ));
      })}

      {layers.societies && <Societies list={societies} />}
      {layers.rents && <AreaLabels areas={areas} rents={rents} bhk={bhk} />}

      {layers.jams && chokes.map((c) => {
        const on = chokeLoad(c, hour) >= 0.5;
        return (
          <Marker key={c.id || c.name} position={[c.lat, c.lng]} icon={chokeIcon(on)} zIndexOffset={on ? 500 : 0}>
            <Tooltip direction="top" offset={[0, -8]}>{c.name}{on ? ` — about +${c.delay} min now` : " — clear now"}</Tooltip>
          </Marker>
        );
      })}

      {(ranked || []).slice(0, 5).map((a, i) => (
        <Marker key={`rank-${a.key}`} position={[a.lat, a.lng]} icon={badgeIcon(i + 1)} zIndexOffset={900}>
          <Tooltip direction="top" offset={[0, -12]}>#{i + 1} {a.label}</Tooltip>
        </Marker>
      ))}
      {offices.map((o, i) => (
        <Marker key={`office-${i}`} position={[o.lat, o.lng]} icon={officeIcon(o.color, o.letter)} zIndexOffset={1000}>
          <Tooltip direction="top" offset={[0, -28]}>{o.who}: {o.name}</Tooltip>
        </Marker>
      ))}
    </MapContainer>
  );
}
