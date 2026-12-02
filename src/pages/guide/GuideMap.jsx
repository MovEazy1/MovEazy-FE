/**
 * The rental guide's map (Leaflet, loaded after the page): office-time jams
 * on the corridors and choke points at the chosen hour, the metro as it runs
 * on the chosen date (upcoming lines dashed), gated societies, area rents set
 * in the CRM, the visitor's offices and — once they ask — their commute
 * colour wash and the best areas numbered.
 */
import { useEffect, useMemo, useState } from "react";
import { Circle, CircleMarker, ImageOverlay, MapContainer, Marker, Polyline, Popup, TileLayer, Tooltip, useMap, useMapEvents } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { chokeLoad, corridorLoad } from "../../lib/guide/engine";
import { PERSON_COLORS, inrShort } from "../../lib/guide/plan";
import { BASEMAP } from "../../lib/guide/cities";
import { fromFive, societyScore } from "../../lib/guide/factors";
import { areaRent } from "../../lib/guide/rank";
import { AreaFacts } from "./GuideAreaCard";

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

function AreaLabels({ areas, rents, bhk, levels }) {
  const z = useZoom();
  if (z < 12) return null;
  return areas.map((a) => {
    const r = a.rent || areaRent(rents, a.label, bhk, (levels?.society ?? 0) >= 2);
    const rent = r ? `${bhk}${r.kind === "society" ? " society" : ""} ${inrShort(r.value)}` : "";
    return <Marker key={a.key} position={[a.lat, a.lng]} icon={labelIcon(a.label, rent)} interactive={false} />;
  });
}

const lensColor = (v) => (v === null || v === undefined ? "#94A3B8" : v >= 0.75 ? "#16A34A" : v >= 0.55 ? "#84CC16" : v >= 0.4 ? "#EAB308" : v >= 0.25 ? "#F97316" : "#DC2626");

/** Each area's value under the chosen lens, 0–1 (1 = best for a renter), or null. */
function lensValues(lens, areas, rents, bhk, levels) {
  const out = {};
  if (lens === "rent") {
    const vals = areas.map((a) => [a.key, a.rent?.value ?? areaRent(rents, a.label, bhk, (levels?.society ?? 0) >= 2)?.value ?? null]);
    const known = vals.map(([, v]) => v).filter((v) => v > 0);
    const lo = Math.min(...known);
    const hi = Math.max(...known);
    for (const [k, v] of vals) out[k] = v > 0 ? (hi > lo ? 1 - (v - lo) / (hi - lo) : 0.6) : null;
    return out;
  }
  for (const a of areas) {
    const raw = a.profileScores || a.scores || {};
    out[a.key] = lens === "match" ? (a.match ? a.match.score / 100 : null)
      : lens === "society" ? (fromFive(raw.society) ?? societyScore(a.societies))
      : fromFive(raw[lens]);
  }
  return out;
}

/** The areas as soft zones coloured by the lens; tap one for its card. */
function AreaLens({ lens, areas, rents, bhk, levels, labelOf, onArea }) {
  const values = useMemo(() => (lens ? lensValues(lens, areas, rents, bhk, levels) : {}), [lens, areas, rents, bhk, levels]);
  if (!lens) return null;
  return areas.map((a) => {
    const v = values[a.key];
    const color = lensColor(v);
    const rent = a.rent || areaRent(rents, a.label, bhk, (levels?.society ?? 0) >= 2);
    return (
      <Circle key={`lens-${a.key}`} center={[a.lat, a.lng]} radius={Math.max(600, (Number(a.km) || 1.2) * 850)}
        pathOptions={{ color, weight: 1.5, opacity: 0.8, fillColor: color, fillOpacity: v === null || v === undefined ? 0.06 : 0.2 }}>
        <Tooltip sticky>{a.label}{a.match ? ` · ${a.match.score}% fit` : ""}</Tooltip>
        <Popup maxWidth={340} minWidth={260}>
          <div className="rg-pop rg-areapop">
            <b>{a.label}</b>
            {a.match && <span className="rg-match">{a.match.score}% fit for you</span>}
            <AreaFacts area={{ ...a, rent }} bhk={bhk} labelOf={labelOf} onArea={onArea} />
          </div>
        </Popup>
      </Circle>
    );
  });
}

export default function GuideMap({
  guide, settings, shapes, hour, when, layers, societies, rents, areas, heat, grid, people, ranked, focus, picking, onPick, bhk = "2 BHK",
  lens = "", lensAreas, levels, labelOf = (k) => k, onArea,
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

      <AreaLens lens={lens} areas={lensAreas || areas} rents={rents} bhk={bhk} levels={levels} labelOf={labelOf} onArea={onArea} />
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
      {layers.rents && <AreaLabels areas={lensAreas || areas} rents={rents} bhk={bhk} levels={levels} />}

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
