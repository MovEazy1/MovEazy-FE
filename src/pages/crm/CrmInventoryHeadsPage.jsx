/**
 * CRM → City Inventory Head (super admin only): everything each head did.
 *
 * Pick a head and a date range: the counts on top (flats, requests, shared,
 * client actions, partners, views), then a timeline of every line, filterable by
 * type, each linking to its flat, client or request. From crm_staff_activity
 * (city_inventory_head.sql), which only the super admin can read; kept forever.
 */
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useCrm } from "./CrmShell";
import { C, Chip, Empty, Loading } from "./crmUi";
import { ACTIVITY_GROUPS, countByGroup, describeDetail, fetchHeadActivity, fetchInventoryHeads, kindGroup, kindLabel } from "../../lib/inventoryHeads";

const istDay = (d = new Date()) => new Date(d.getTime() + 5.5 * 3600000).toISOString().slice(0, 10);
const shift = (day, n) => istDay(new Date(new Date(`${day}T12:00:00+05:30`).getTime() + n * 86400000));
const ALL = "all";

const RANGES = [
  ["today", "Today", () => [istDay(), istDay()]],
  ["yesterday", "Yesterday", () => [shift(istDay(), -1), shift(istDay(), -1)]],
  ["7", "Last 7 days", () => [shift(istDay(), -6), istDay()]],
  ["30", "Last 30 days", () => [shift(istDay(), -29), istDay()]],
];

function linkFor(r) {
  if (r.entity === "flat" || r.entity === "deal") return { href: `/property/${r.entity_id}`, external: true };
  if (r.entity === "client") return { to: `/crm/clients?client=${r.entity_id}` };
  if (r.entity === "request") return { to: "/crm/inventory-requests" };
  if (r.entity === "partner") return { to: "/crm/brokers?view=partners" };
  return null;
}

export default function CrmInventoryHeadsPage() {
  const { access } = useCrm();
  const isSuper = access.role === "super_admin";
  const [heads, setHeads] = useState(null);
  const [email, setEmail] = useState("");
  const [range, setRange] = useState("today");
  const [from, setFrom] = useState(istDay());
  const [to, setTo] = useState(istDay());
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState("");
  const [group, setGroup] = useState(ALL);

  useEffect(() => {
    if (!isSuper) return;
    fetchInventoryHeads().then((h) => { setHeads(h); setEmail((e) => e || h[0]?.email || ""); }, (e) => { setHeads([]); setErr(e.message); });
  }, [isSuper]);

  useEffect(() => {
    if (!email) return undefined;
    let live = true;
    setRows(null);
    fetchHeadActivity(email, from, to).then((r) => { if (live) setRows(r); }, (e) => { if (live) { setRows([]); setErr(e.message); } });
    return () => { live = false; };
  }, [email, from, to]);

  const counts = useMemo(() => countByGroup(rows), [rows]);
  const shown = useMemo(() => (rows ?? []).filter((r) => group === ALL || kindGroup(r.kind) === group), [rows, group]);
  const byDay = useMemo(() => {
    const m = new Map();
    for (const r of shown) {
      const d = istDay(new Date(r.at));
      if (!m.has(d)) m.set(d, []);
      m.get(d).push(r);
    }
    return [...m.entries()];
  }, [shown]);

  if (!isSuper) return <Empty>Only the super admin sees this.</Empty>;
  const pickRange = (id) => { const r = RANGES.find((x) => x[0] === id); setRange(id); if (r) { const [a, b] = r[2](); setFrom(a); setTo(b); } };
  const head = heads?.find((h) => h.email === email);

  return (
    <div style={{ padding: 18, maxWidth: 1100, width: "100%", margin: "0 auto" }}>
      <h1 style={{ fontSize: 21, fontWeight: 800, margin: "0 0 4px" }}>City Inventory Head</h1>
      <p className="crm-mute" style={{ margin: "0 0 14px", fontSize: 12.5 }}>
        Everything each head does — flats added and edited, requests to partners, flats shared, client actions, partner changes, and the
        records they open. Only you see this. Add a head on the Team page.
      </p>
      {heads === null && <Loading label="Loading…" />}
      {heads?.length === 0 && !err && <Empty>No City Inventory Heads yet. Add one on the Team page (role: City Inventory Head).</Empty>}
      {heads?.length > 0 && (
        <>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 10 }}>
            <select className="crm-input" value={email} onChange={(e) => setEmail(e.target.value)} style={{ minWidth: 240 }}>
              {heads.map((h) => (
                <option key={h.email} value={h.email}>
                  {h.email}{h.cities?.length ? ` · ${h.cities.join(", ")}` : h.notes === "(no longer a head)" ? " · no longer a head" : " · every city"}
                </option>
              ))}
            </select>
            {RANGES.map(([id, label]) => <Chip key={id} on={range === id} onClick={() => pickRange(id)}>{label}</Chip>)}
            <input type="date" className="crm-input" value={from} max={to} onChange={(e) => { setRange("custom"); setFrom(e.target.value); }} style={{ width: 150 }} />
            <span className="crm-mute">to</span>
            <input type="date" className="crm-input" value={to} min={from} max={istDay()} onChange={(e) => { setRange("custom"); setTo(e.target.value); }} style={{ width: 150 }} />
          </div>
          {head?.last_at && <div className="crm-mute" style={{ fontSize: 12, marginBottom: 10 }}>Last action {new Date(head.last_at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</div>}

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(140px, 1fr))", gap: 8, marginBottom: 12 }}>
            {ACTIVITY_GROUPS.map(([g, label]) => (
              <button key={g} type="button" className="crm-card" onClick={() => setGroup(group === g ? ALL : g)}
                style={{ padding: 10, textAlign: "left", borderColor: group === g ? C.accent : C.line, background: group === g ? C.accentSoft : C.bg }}>
                <div className="crm-label">{label}</div>
                <div className="crm-num" style={{ fontSize: 22, fontWeight: 800 }}>{rows ? counts[g] : "…"}</div>
              </button>
            ))}
          </div>

          {err && <Empty>{err}</Empty>}
          {rows === null && <Loading label="Loading their activity…" />}
          {rows && shown.length === 0 && !err && <Empty>Nothing in this range{group !== ALL ? " of this type" : ""}.</Empty>}
          {byDay.map(([day, list]) => (
            <div key={day} style={{ marginBottom: 14 }}>
              <div className="crm-label" style={{ margin: "6px 0" }}>
                {new Date(`${day}T12:00:00+05:30`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" })} · {list.length}
              </div>
              <div className="crm-card" style={{ padding: 0 }}>
                {list.map((r, i) => {
                  const l = linkFor(r);
                  const label = r.label || r.entity_id;
                  return (
                    <div key={r.id} style={{ display: "flex", gap: 10, padding: "8px 10px", borderTop: i ? `1px solid ${C.lineSoft}` : "none", alignItems: "baseline" }}>
                      <span className="crm-mute crm-num" style={{ fontSize: 11.5, width: 62, flex: "none" }}>
                        {new Date(r.at).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}
                      </span>
                      <span className="crm-chip" style={{ pointerEvents: "none", flex: "none" }}>{kindLabel(r.kind)}</span>
                      <div style={{ flex: 1, minWidth: 0, fontSize: 12.5 }}>
                        {l?.to ? <Link to={l.to}>{label}</Link> : l?.href ? <a href={l.href} target="_blank" rel="noreferrer">{label}</a> : label}
                        {r.city && <span className="crm-mute" style={{ fontSize: 11 }}> · {r.city}</span>}
                        {describeDetail(r) && <div className="crm-dim" style={{ fontSize: 12, wordBreak: "break-word" }}>{describeDetail(r)}</div>}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
          {rows?.length === 3000 && <div className="crm-mute" style={{ fontSize: 12 }}>Showing the latest 3,000 — narrow the dates to see older ones.</div>}
        </>
      )}
    </div>
  );
}
