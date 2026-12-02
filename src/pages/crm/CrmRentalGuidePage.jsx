/**
 * CRM → Rental guide: what moveazy.co.in/rental-guide uses for a city, the
 * team's to tune (rental_guide.sql):
 *
 *   Choke points  add (tap the map), drag, rename, the typical extra wait at
 *                 their worst and their bad hours, switch off, remove
 *   Jammed roads  each corridor's peak speed and bad hours, or off (shapes are built in)
 *   Metro         each line's status and expected opening month (upcoming lines are dashed)
 *   Words         the "brokers mapped" number and every tip's text
 *
 * Saved whole for the city; the guide reads it on its next visit. The
 * standard rents shown on the map live in CRM → Deals → Deal of the Day.
 */
import { useEffect, useMemo, useState } from "react";
import { MapContainer, Marker, Polyline, TileLayer, Tooltip, useMapEvents } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { useCrm } from "./CrmShell";
import { Btn, C, Chip, Toast } from "./crmUi";
import { BASEMAP, GUIDE_CITIES } from "../../lib/guide/cities";
import { fetchGuide, saveGuideSettings } from "../../lib/guide/guideApi";
import { TIP_DEFAULTS, TIP_ORDER } from "../guide/GuideTips";
import CrmGuideAreas from "./CrmGuideAreas";

const errText = (e) => e?.message || "Something went wrong.";
/** [[8,11],[17,21]] ↔ "8–11, 17–21" */
export const hoursText = (h) => (h || []).map(([a, b]) => `${a}–${b}`).join(", ");
export function parseHours(t) {
  const out = [];
  for (const part of String(t || "").split(",")) {
    const m = /^\s*(\d{1,2}(?:\.\d+)?)\s*[-–to]+\s*(\d{1,2}(?:\.\d+)?)\s*$/.exec(part);
    if (!m) { if (part.trim()) return null; continue; }
    const a = Number(m[1]);
    const b = Number(m[2]);
    if (!(a >= 0 && b <= 24 && a < b)) return null;
    out.push([a, b]);
  }
  return out;
}

const dotIcon = (on, sel) => L.divIcon({
  className: "",
  html: `<div style="width:${sel ? 20 : 15}px;height:${sel ? 20 : 15}px;border-radius:99px;background:${on ? "#DC2626" : "#94A3B8"};border:2px solid #fff;box-shadow:0 1px 5px rgba(0,0,0,.4)"></div>`,
  iconSize: [sel ? 20 : 15, sel ? 20 : 15], iconAnchor: [sel ? 10 : 7.5, sel ? 10 : 7.5],
});

function MapClicks({ on, onAdd }) {
  useMapEvents({ click: (e) => { if (on) onAdd(e.latlng.lat, e.latlng.lng); } });
  return null;
}

function HoursInput({ value, onChange, disabled }) {
  const [t, setT] = useState(hoursText(value));
  const [bad, setBad] = useState(false);
  useEffect(() => { setT(hoursText(value)); }, [value]);
  return (
    <input className="crm-input" style={{ width: 120, borderColor: bad ? C.coral : undefined }} value={t} disabled={disabled}
      placeholder="8–11, 17–21" aria-label="Bad hours"
      onChange={(e) => { setT(e.target.value); const h = parseHours(e.target.value); setBad(h === null); if (h) onChange(h); }} />
  );
}

function ChokesTab({ draft, setDraft, guide, shapes, base }) {
  const [adding, setAdding] = useState(false);
  const [sel, setSel] = useState(null);
  const chokes = draft.chokes;
  const set = (i, patch) => setDraft((d) => ({ ...d, chokes: d.chokes.map((c, k) => (k === i ? { ...c, ...patch } : c)) }));
  const add = (lat, lng) => {
    const id = `c${Date.now().toString(36)}`;
    setDraft((d) => ({ ...d, chokes: [...d.chokes, { id, name: "New choke point", lat: +lat.toFixed(5), lng: +lng.toFixed(5), delay: 5, hours: [[8, 11], [17, 21]] }] }));
    setSel(id);
    setAdding(false);
  };
  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <Btn sm variant={adding ? "primary" : undefined} onClick={() => setAdding((a) => !a)}>{adding ? "Tap the map to place it…" : "+ Add a choke point"}</Btn>
        <span style={{ fontSize: 12.5, color: C.textDim }}>Drag a dot to move it. Red = on, grey = switched off.</span>
      </div>
      <div style={{ height: 420, borderRadius: 12, overflow: "hidden", border: `1px solid ${C.line}` }}>
        <MapContainer center={guide.centre} zoom={guide.zoom} style={{ height: "100%", width: "100%" }} scrollWheelZoom>
          <TileLayer url={BASEMAP.url} attribution={BASEMAP.attribution} />
          <MapClicks on={adding} onAdd={add} />
          {shapes && (base?.corridors || []).map((r) => (shapes.corridors[r.key] || []).map((pts, i) => (
            <Polyline key={`${r.key}-${i}`} positions={pts} pathOptions={{ color: draft.roads[r.key]?.off ? "#CBD5E1" : "#F97316", weight: 3, opacity: 0.7 }} />
          )))}
          {chokes.map((c, i) => (
            <Marker key={c.id || i} position={[c.lat, c.lng]} icon={dotIcon(!c.off, sel === c.id)} draggable
              eventHandlers={{ dragend: (e) => { const p = e.target.getLatLng(); set(i, { lat: +p.lat.toFixed(5), lng: +p.lng.toFixed(5) }); }, click: () => setSel(c.id) }}>
              <Tooltip>{c.name} · +{c.delay} min</Tooltip>
            </Marker>
          ))}
        </MapContainer>
      </div>
      <div style={{ overflowX: "auto" }}>
        <table style={{ borderCollapse: "collapse", fontSize: 13, width: "100%" }}>
          <thead><tr><th style={th}>Name</th><th style={th}>Extra wait at worst (min)</th><th style={th}>Bad hours</th><th style={th}>On</th><th style={th} /></tr></thead>
          <tbody>
            {chokes.map((c, i) => (
              <tr key={c.id || i} style={{ background: sel === c.id ? C.surface : undefined }} onClick={() => setSel(c.id)}>
                <td style={td}><input className="crm-input" style={{ width: 230 }} value={c.name} onChange={(e) => set(i, { name: e.target.value.slice(0, 60) })} aria-label="Name" /></td>
                <td style={td}><input className="crm-input" style={{ width: 70 }} inputMode="numeric" value={c.delay} onChange={(e) => set(i, { delay: Math.min(60, Number(e.target.value.replace(/[^\d]/g, "")) || 0) })} aria-label="Extra minutes" /></td>
                <td style={td}><HoursInput value={c.hours} onChange={(h) => set(i, { hours: h })} /></td>
                <td style={td}><input type="checkbox" checked={!c.off} onChange={(e) => set(i, { off: !e.target.checked })} aria-label="On" /></td>
                <td style={td}><Btn sm variant="danger" onClick={() => setDraft((d) => ({ ...d, chokes: d.chokes.filter((_, k) => k !== i) }))}>Remove</Btn></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function RoadsTab({ draft, setDraft, base }) {
  const set = (key, patch) => setDraft((d) => ({ ...d, roads: { ...d.roads, [key]: { ...(d.roads[key] || {}), ...patch } } }));
  return (
    <div style={{ overflowX: "auto" }}>
      <p style={{ margin: "0 0 8px", fontSize: 12.5, color: C.textDim, maxWidth: "80ch", lineHeight: 1.55 }}>
        A car&apos;s average speed on the road in its bad hours (the hour before and after ramp in and out). Lower = slower commutes through it on the guide.
      </p>
      <table style={{ borderCollapse: "collapse", fontSize: 13, width: "100%" }}>
        <thead><tr><th style={th}>Road</th><th style={th}>Peak speed (km/h)</th><th style={th}>Bad hours</th><th style={th}>On</th></tr></thead>
        <tbody>
          {(base?.corridors || []).map((r) => {
            const o = { ...r, ...(draft.roads[r.key] || {}) };
            return (
              <tr key={r.key}>
                <td style={td}><b>{r.name}</b></td>
                <td style={td}><input className="crm-input" style={{ width: 70 }} inputMode="numeric" value={o.peak} onChange={(e) => set(r.key, { peak: Math.max(3, Math.min(60, Number(e.target.value.replace(/[^\d]/g, "")) || 3)) })} aria-label="Peak speed" /></td>
                <td style={td}><HoursInput value={o.hours} onChange={(h) => set(r.key, { hours: h })} /></td>
                <td style={td}><input type="checkbox" checked={!o.off} onChange={(e) => set(r.key, { off: !e.target.checked })} aria-label="On" /></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function MetroTab({ draft, setDraft, base }) {
  const set = (key, patch) => setDraft((d) => ({ ...d, metro: { ...d.metro, [key]: { ...(d.metro[key] || {}), ...patch } } }));
  return (
    <div style={{ overflowX: "auto" }}>
      <p style={{ margin: "0 0 8px", fontSize: 12.5, color: C.textDim, maxWidth: "80ch", lineHeight: 1.55 }}>
        Upcoming lines show dashed, and count for metro riders once the visitor picks a date on or after their opening month. Mark a line Open the day it opens.
      </p>
      <table style={{ borderCollapse: "collapse", fontSize: 13, width: "100%" }}>
        <thead><tr><th style={th}>Line</th><th style={th}>Stations</th><th style={th}>Status</th><th style={th}>Expected opening</th></tr></thead>
        <tbody>
          {(base?.metro || []).map((l) => {
            const o = { ...l, ...(draft.metro[l.key] || {}) };
            return (
              <tr key={l.key}>
                <td style={td}><span style={{ display: "inline-block", width: 10, height: 10, borderRadius: 99, background: l.color, marginRight: 8 }} /><b>{l.name}</b></td>
                <td style={td}>{l.stations.length} · {l.stations[0][0]} → {l.stations[l.stations.length - 1][0]}</td>
                <td style={td}>
                  <select className="crm-input" value={o.status} onChange={(e) => set(l.key, { status: e.target.value })} aria-label="Status">
                    <option value="open">Open</option><option value="upcoming">Upcoming</option>
                  </select>
                </td>
                <td style={td}><input className="crm-input" type="month" value={o.opens || ""} onChange={(e) => set(l.key, { opens: e.target.value })} aria-label="Expected opening" /></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function WordsTab({ draft, setDraft }) {
  const setTip = (k, patch) => setDraft((d) => ({ ...d, tips: { ...d.tips, [k]: { ...(d.tips[k] || {}), ...patch } } }));
  return (
    <div style={{ display: "grid", gap: 14 }}>
      <label style={{ display: "grid", gap: 6, maxWidth: 320, fontSize: 13, fontWeight: 700 }}>
        Brokers mapped (shown on “How MovEazy works”; 0 hides it)
        <input className="crm-input" inputMode="numeric" value={draft.brokers || ""} placeholder="e.g. 1240"
          onChange={(e) => setDraft((d) => ({ ...d, brokers: Number(e.target.value.replace(/[^\d]/g, "")) || 0 }))} />
      </label>
      <p style={{ margin: 0, fontSize: 12.5, color: C.textDim }}>A blank line starts a new paragraph; a line starting with “- ” is a list point. Leave a box as it is to keep our wording.</p>
      {TIP_ORDER.map((k) => {
        const t = { ...TIP_DEFAULTS[k], ...(draft.tips[k] || {}) };
        return (
          <div key={k} style={{ border: `1px solid ${C.line}`, borderRadius: 12, padding: 12, display: "grid", gap: 8 }}>
            <input className="crm-input" style={{ fontWeight: 800 }} value={t.title} onChange={(e) => setTip(k, { title: e.target.value.slice(0, 80) })} aria-label="Title" />
            <input className="crm-input" value={t.short} onChange={(e) => setTip(k, { short: e.target.value.slice(0, 100) })} aria-label="One line under the title" />
            <textarea className="crm-input" rows={6} value={t.body} onChange={(e) => setTip(k, { body: e.target.value.slice(0, 2500) })} aria-label="Text" />
            <input className="crm-input" value={t.take} onChange={(e) => setTip(k, { take: e.target.value.slice(0, 200) })} aria-label="Takeaway line" />
          </div>
        );
      })}
    </div>
  );
}

const fromRemote = (settings, base) => ({
  roads: settings?.roads || {},
  chokes: Array.isArray(settings?.chokes) ? settings.chokes : (base?.chokes || []),
  metro: settings?.metro || {},
  brokers: Number(settings?.brokers) || 0,
  tips: settings?.tips || {},
});

export default function CrmRentalGuidePage() {
  const { city: crmCity } = useCrm();
  const names = Object.keys(GUIDE_CITIES);
  const [city, setCity] = useState(() => (names.includes(crmCity) ? crmCity : names[0]));
  useEffect(() => { if (names.includes(crmCity)) setCity(crmCity); }, [crmCity]); // eslint-disable-line react-hooks/exhaustive-deps
  const guide = GUIDE_CITIES[city];
  const [base, setBase] = useState(null);
  const [shapes, setShapes] = useState(null);
  const [saved, setSaved] = useState(null);
  const [draft, setDraft] = useState(null);
  const [tab, setTab] = useState("areas");
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState(null);
  const say = (message, tone = "ok") => { setToast({ message, tone }); setTimeout(() => setToast(null), 3200); };

  useEffect(() => {
    let live = true;
    setDraft(null);
    Promise.all([guide.base(), guide.shapes(), fetchGuide(city)]).then(([b, s, g]) => {
      if (!live) return;
      setBase(b); setShapes(s); setSaved(g.settings || {}); setDraft(fromRemote(g.settings, b));
    }, (e) => live && say(errText(e), "error"));
    return () => { live = false; };
  }, [city, guide]);

  const dirty = useMemo(() => draft && saved && JSON.stringify(draft) !== JSON.stringify(fromRemote(saved, base)), [draft, saved, base]);
  const save = async () => {
    setBusy(true);
    try {
      const g = await saveGuideSettings(city, draft);
      setSaved(g.settings || {});
      setDraft(fromRemote(g.settings, base));
      say("Saved — the guide uses it from the next visit");
    } catch (e) { say(errText(e), "error"); } finally { setBusy(false); }
  };
  const resetChokes = () => { if (window.confirm("Put back our original choke point list? Your changes to choke points will be replaced.")) setDraft((d) => ({ ...d, chokes: base?.chokes || [] })); };

  return (
    <div className="crm-scroll" style={{ flex: 1 }}>
      <div style={{ padding: 20, display: "flex", flexDirection: "column", gap: 14, maxWidth: 1100 }}>
        <div>
          <h1 style={{ fontSize: 21, fontWeight: 800, margin: "0 0 6px", display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            Rental guide —
            <select className="crm-input" style={{ width: "auto", fontSize: 15, fontWeight: 700 }} value={city} onChange={(e) => setCity(e.target.value)} aria-label="Which city's guide">
              {names.map((n) => <option key={n} value={n}>{GUIDE_CITIES[n].label}</option>)}
            </select>
          </h1>
          <p style={{ color: C.textDim, fontSize: 13.5, margin: 0, maxWidth: "80ch", lineHeight: 1.6 }}>
            What <a href="/rental-guide" target="_blank" rel="noreferrer">moveazy.co.in/rental-guide</a> uses to work out office-hour commutes and draw the map.
            Area rents on the map are the standard rents in Deals → Deal of the Day. {crmCity && crmCity !== "all" && !names.includes(crmCity) ? `${crmCity} has no guide yet — showing ${guide.label}.` : ""}
          </p>
        </div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
          {[["areas", "Areas"], ["chokes", "Choke points"], ["roads", "Jammed roads"], ["metro", "Metro"], ["words", "Words & numbers"]].map(([k, l]) => <Chip key={k} on={tab === k} onClick={() => setTab(k)}>{l}</Chip>)}
          <span style={{ flex: 1 }} />
          {tab === "chokes" && draft && <Btn sm onClick={resetChokes}>Put back our list</Btn>}
          <Btn variant="primary" disabled={!dirty || busy} onClick={save}>{busy ? "Saving…" : dirty ? "Save changes" : "Saved"}</Btn>
        </div>
        {!draft ? <p style={{ color: C.textDim }}>Loading…</p> : (
          <>
            {tab === "chokes" && <ChokesTab draft={draft} setDraft={setDraft} guide={guide} shapes={shapes} base={base} />}
            {tab === "roads" && <RoadsTab draft={draft} setDraft={setDraft} base={base} />}
            {tab === "metro" && <MetroTab draft={draft} setDraft={setDraft} base={base} />}
            {tab === "words" && <WordsTab draft={draft} setDraft={setDraft} />}
            {tab === "areas" && <CrmGuideAreas city={city} say={say} />}
          </>
        )}
      </div>
      {toast && <Toast message={toast.message} tone={toast.tone} />}
    </div>
  );
}

const th = { padding: "6px 8px", textAlign: "left", fontSize: 12, color: C.textMute, borderBottom: `1px solid ${C.line}`, whiteSpace: "nowrap" };
const td = { padding: "6px 8px", borderBottom: `1px solid ${C.lineSoft}`, verticalAlign: "middle" };
