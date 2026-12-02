/**
 * CRM → Rental guide → Areas: what the guide says about each area — its 1–5
 * scores (gated societies, neighbourhood, cafes, walkability, calm traffic,
 * quiet, greenery, schools), tags, nearby alternatives and notes — plus the
 * live count of societies on our map and OpenStreetMap's counts, for
 * reference. Saved one area at a time (rental_guide_areas.sql). Area rents
 * and maintenance live in Deals → Deal of the Day → Standard rents.
 */
import { useEffect, useMemo, useState } from "react";
import { Btn, C } from "./crmUi";
import { fetchGuideAreas, saveGuideArea } from "../../lib/guide/guideApi";

const SCORES = [
  ["society", "Gated societies"], ["safety", "Neighbourhood"], ["cafes", "Cafes & eating out"], ["walk", "Walkability"],
  ["traffic", "Calm traffic (5 = calm)"], ["quiet", "Quiet streets"], ["green", "Parks & greenery"], ["schools", "Schools"],
];
const errText = (e) => e?.message || "Something went wrong.";
const toForm = (a) => ({
  label: a.label, km: String(a.km ?? 1.2),
  scores: Object.fromEntries(SCORES.map(([k]) => [k, a.scores?.[k] ?? ""])),
  tags: (a.tags || []).join(", "), alternatives: (a.alternatives || []).join(", "), notes: a.notes || "",
});

function AreaRow({ area, keys, city, say, onSaved, open, onToggle }) {
  const [f, setF] = useState(() => toForm(area));
  const [busy, setBusy] = useState(false);
  useEffect(() => { setF(toForm(area)); }, [area]);
  const dirty = JSON.stringify(f) !== JSON.stringify(toForm(area));
  const unknown = f.alternatives.split(",").map((x) => x.trim()).filter((x) => x && !keys.has(x));
  const save = async () => {
    setBusy(true);
    try {
      const scores = Object.fromEntries(Object.entries(f.scores).map(([k, v]) => [k, v === "" ? null : Number(v)]));
      onSaved(await saveGuideArea(city, area.key, {
        label: f.label, km: Number(f.km) || 1.2, scores,
        tags: f.tags.split(",").map((x) => x.trim()).filter(Boolean),
        alternatives: f.alternatives.split(",").map((x) => x.trim()).filter(Boolean),
        notes: f.notes,
      }));
      say(`${f.label} saved — the guide shows it from the next visit`);
    } catch (e) { say(errText(e), "error"); } finally { setBusy(false); }
  };
  return (
    <div style={{ border: `1px solid ${C.line}`, borderRadius: 12, background: C.bg }}>
      <button type="button" onClick={onToggle} style={{ width: "100%", display: "flex", alignItems: "center", gap: 10, padding: "10px 12px", border: 0, background: "none", cursor: "pointer", textAlign: "left", font: "inherit" }}>
        <b style={{ flex: 1 }}>{area.label}</b>
        <span style={{ fontSize: 12, color: C.textMute }}>{area.key}</span>
        <span style={{ fontSize: 12, color: C.textDim }}>Societies on map: {area.societies ?? "—"}</span>
        <span style={{ fontSize: 12, color: C.textDim }}>Gated score {area.scores?.society ?? "—"}/5</span>
      </button>
      {open && (
        <div style={{ padding: "0 12px 12px", display: "grid", gap: 10 }}>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <label style={lbl}>Name<input className="crm-input" value={f.label} onChange={(e) => setF({ ...f, label: e.target.value.slice(0, 60) })} /></label>
            <label style={lbl}>Reach (km)<input className="crm-input" style={{ width: 80 }} value={f.km} inputMode="decimal" onChange={(e) => setF({ ...f, km: e.target.value.replace(/[^\d.]/g, "") })} /></label>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(170px, 1fr))", gap: 8 }}>
            {SCORES.map(([k, label]) => (
              <label key={k} style={lbl}>{label}
                <select className="crm-input" value={f.scores[k]} onChange={(e) => setF({ ...f, scores: { ...f.scores, [k]: e.target.value } })}>
                  <option value="">Not set</option>
                  {[1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5].map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
              </label>
            ))}
          </div>
          <label style={lbl}>Tags (comma separated, up to 8)<input className="crm-input" value={f.tags} onChange={(e) => setF({ ...f, tags: e.target.value })} placeholder="Cafes everywhere, Few gated societies" /></label>
          <label style={lbl}>Nearby alternatives (area keys, comma separated)
            <input className="crm-input" value={f.alternatives} onChange={(e) => setF({ ...f, alternatives: e.target.value })} placeholder="silver, hosaroad, haralur" />
            {unknown.length > 0 && <span style={{ color: C.coral, fontSize: 12 }}>Not an area key: {unknown.join(", ")}</span>}
          </label>
          <label style={lbl}>What the guide says about it
            <textarea className="crm-input" rows={4} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value.slice(0, 1500) })} />
          </label>
          <p style={{ margin: 0, fontSize: 12, color: C.textMute }}>
            OpenStreetMap within 1.2 km: {Object.entries(area.osm || {}).map(([k, v]) => `${v} ${k}`).join(" · ") || "—"}
          </p>
          <div><Btn sm variant="primary" disabled={!dirty || busy || unknown.length > 0} onClick={save}>{busy ? "Saving…" : dirty ? "Save area" : "Saved"}</Btn></div>
        </div>
      )}
    </div>
  );
}

function NewArea({ city, say, onSaved }) {
  const [f, setF] = useState({ key: "", label: "", lat: "", lng: "" });
  const [busy, setBusy] = useState(false);
  const add = async () => {
    setBusy(true);
    try {
      onSaved(await saveGuideArea(city, f.key.trim().toLowerCase(), { label: f.label, lat: Number(f.lat), lng: Number(f.lng) }));
      say(`${f.label} added`);
      setF({ key: "", label: "", lat: "", lng: "" });
    } catch (e) { say(errText(e), "error"); } finally { setBusy(false); }
  };
  return (
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-end" }}>
      <label style={lbl}>New area key<input className="crm-input" style={{ width: 130 }} value={f.key} placeholder="e.g. hoodi" onChange={(e) => setF({ ...f, key: e.target.value.replace(/[^a-z0-9-]/gi, "").toLowerCase() })} /></label>
      <label style={lbl}>Name<input className="crm-input" style={{ width: 170 }} value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} /></label>
      <label style={lbl}>Lat<input className="crm-input" style={{ width: 100 }} value={f.lat} onChange={(e) => setF({ ...f, lat: e.target.value.replace(/[^\d.]/g, "") })} /></label>
      <label style={lbl}>Lng<input className="crm-input" style={{ width: 100 }} value={f.lng} onChange={(e) => setF({ ...f, lng: e.target.value.replace(/[^\d.]/g, "") })} /></label>
      <Btn sm disabled={busy || f.key.length < 2 || !f.label || !f.lat || !f.lng} onClick={add}>{busy ? "…" : "+ Add area"}</Btn>
    </div>
  );
}

export default function CrmGuideAreas({ city, say }) {
  const [areas, setAreas] = useState(null);
  const [open, setOpen] = useState("");
  const [q, setQ] = useState("");
  useEffect(() => { setAreas(null); fetchGuideAreas(city).then(setAreas, (e) => { say(errText(e), "error"); setAreas([]); }); }, [city, say]);
  const keys = useMemo(() => new Set((areas || []).map((a) => a.key)), [areas]);
  if (areas === null) return <p style={{ color: C.textDim }}>Loading…</p>;
  const shown = areas.filter((a) => !q || `${a.label} ${a.key}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <div style={{ display: "grid", gap: 10 }}>
      <p style={{ margin: 0, fontSize: 12.5, color: C.textDim, maxWidth: "85ch", lineHeight: 1.55 }}>
        These scores (1 = poor, 5 = great for a renter), tags, notes and alternatives are what the guide shows for each area, and what it uses to rank areas
        by what matters to each person. Rents and maintenance come from Deals → Deal of the Day → Standard rents.
      </p>
      <input className="crm-input" style={{ maxWidth: 280 }} placeholder="Find an area" value={q} onChange={(e) => setQ(e.target.value)} />
      {shown.map((a) => (
        <AreaRow key={a.key} area={a} keys={keys} city={city} say={say} onSaved={setAreas} open={open === a.key} onToggle={() => setOpen(open === a.key ? "" : a.key)} />
      ))}
      <NewArea city={city} say={say} onSaved={setAreas} />
    </div>
  );
}

const lbl = { display: "grid", gap: 4, fontSize: 12, fontWeight: 700, color: C.textDim };
