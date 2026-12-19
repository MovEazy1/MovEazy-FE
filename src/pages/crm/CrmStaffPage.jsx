/**
 * CRM → Staff activity (super admin only): what every person in the CRM did,
 * and the switch that shuts somebody out.
 *
 *   warnings   too many records opened, opened but not worked, late night, a new
 *              device or place. "Seen" clears one.
 *   people     one row each for the days picked: opened, numbers shown, calls,
 *              WhatsApps, flats shared, changes. Tap a person to see only them.
 *              Restrict closes the CRM for them at once; Reactivate opens it.
 *   timeline   every line, newest first, by type.
 *
 * Data: crm_staff_activity and MovEazy-BE crm_staff_watch.sql; only the super
 * admin can read it. Kept forever.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, Lock, LockOpen } from "lucide-react";
import { useCrm } from "./CrmShell";
import { Btn, C, Chip, Empty, Loading, Toast } from "./crmUi";
import { ACTIVITY_GROUPS, countByGroup, describeDetail, fetchStaffActivity, kindGroup, kindLabel } from "../../lib/inventoryHeads";
import { fetchStaffSummary, reactivateStaff, restrictStaff, saveLimits, warningSeen } from "../../lib/staffWatch";
import { roleLabel } from "../../lib/adminScopes";

const istDay = (d = new Date()) => new Date(d.getTime() + 5.5 * 3600000).toISOString().slice(0, 10);
const shift = (day, n) => istDay(new Date(new Date(`${day}T12:00:00+05:30`).getTime() + n * 86400000));
const when = (at) => new Date(at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const ALL = "all";
const PAGE = 200;

const RANGES = [
  ["today", "Today", () => [istDay(), istDay()]],
  ["yesterday", "Yesterday", () => [shift(istDay(), -1), shift(istDay(), -1)]],
  ["7", "Last 7 days", () => [shift(istDay(), -6), istDay()]],
  ["30", "Last 30 days", () => [shift(istDay(), -29), istDay()]],
];
const ROLE = (r) => (r === "left" ? "No longer on the team" : roleLabel(r));

function linkFor(r) {
  if (!r.entity_id) return null;
  if (r.entity === "flat" || r.entity === "deal") return { href: `/property/${r.entity_id}` };
  if (r.entity === "client" && r.kind !== "record_deleted") return { to: `/crm/clients?client=${r.entity_id}` };
  if (r.entity === "request") return { to: "/crm/inventory-requests" };
  if (r.entity === "partner") return { to: "/crm/brokers?view=partners" };
  if (r.entity === "page") return { to: r.entity_id };
  return null;
}

export default function CrmStaffPage() {
  const { access } = useCrm();
  const isSuper = access.role === "super_admin";
  const [email, setEmail] = useState("");        // "" = everyone
  const [range, setRange] = useState("today");
  const [[from, to], setDays] = useState(() => [istDay(), istDay()]);
  const [summary, setSummary] = useState(null);
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState("");
  const [group, setGroup] = useState(ALL);
  const [limit, setLimit] = useState(PAGE);
  const [asking, setAsking] = useState(null);    // the person being restricted
  const [busy, setBusy] = useState("");
  const [toast, setToast] = useState(null);
  const timer = useRef(0);
  const say = (message, tone = "ok") => { clearTimeout(timer.current); setToast({ message, tone }); timer.current = setTimeout(() => setToast(null), 4000); };

  const loadSummary = useCallback(() => fetchStaffSummary(from, to).then((s) => { setSummary(s); setErr(""); }, (e) => { setSummary((x) => x ?? { people: [], warnings: [] }); setErr(e.message); }), [from, to]);
  useEffect(() => { if (isSuper) loadSummary(); }, [isSuper, loadSummary]);
  useEffect(() => {
    if (!isSuper) return undefined;
    let live = true;
    setRows(null);
    setLimit(PAGE);
    fetchStaffActivity(email, from, to).then((r) => { if (live) setRows(r); }, (e) => { if (live) { setRows([]); setErr(e.message); } });
    return () => { live = false; };
  }, [isSuper, email, from, to]);

  const counts = useMemo(() => countByGroup(rows), [rows]);
  const picked = useMemo(() => (rows ?? []).filter((r) => group === ALL || kindGroup(r.kind) === group), [rows, group]);
  const byDay = useMemo(() => {
    const m = new Map();
    for (const r of picked.slice(0, limit)) {
      const d = istDay(new Date(r.at));
      if (!m.has(d)) m.set(d, []);
      m.get(d).push(r);
    }
    return [...m.entries()];
  }, [picked, limit]);

  if (!isSuper) return <Empty>Only the super admin sees this.</Empty>;

  const pickRange = (id) => { const r = RANGES.find((x) => x[0] === id); setRange(id); setDays(r[2]()); };
  const act = async (key, fn, done) => {
    setBusy(key);
    try { await fn(); say(done); await loadSummary(); return true; } catch (e) { say(e?.message || "That didn't work", "error"); return false; } finally { setBusy(""); }
  };
  const people = summary?.people ?? [];
  const warnings = summary?.warnings ?? [];

  return (
    <div style={{ padding: 18, maxWidth: 1180, width: "100%", margin: "0 auto" }}>
      <h1 style={{ fontSize: 21, fontWeight: 800, margin: "0 0 4px" }}>Staff activity</h1>
      <p className="crm-mute" style={{ margin: "0 0 14px", fontSize: 12.5 }}>
        What each person does in the CRM: records opened, numbers shown, calls, WhatsApps and every change. Only you see this.
      </p>

      {warnings.length > 0 && (
        <section aria-label="Warnings" style={{ border: `1px solid ${C.coral}`, borderRadius: 10, padding: "8px 12px", marginBottom: 14, background: "#FDF1EE" }}>
          {warnings.map((w) => (
            <div key={w.id} style={{ display: "flex", gap: 8, alignItems: "center", padding: "4px 0", fontSize: 13, flexWrap: "wrap" }}>
              <AlertTriangle size={15} color={C.coral} style={{ flex: "none" }} />
              <span style={{ flex: "1 1 240px", minWidth: 0 }}><b>{w.actor}</b> {w.title} <span className="crm-mute" style={{ fontSize: 11.5 }}>· {when(w.at)}</span></span>
              <Btn sm onClick={() => { setEmail(w.actor); setRange("custom"); setDays([w.day, shift(w.day, w.kind === "night" ? 1 : 0)]); }}>See what they did</Btn>
              <Btn sm disabled={busy === `w${w.id}`} onClick={() => act(`w${w.id}`, () => warningSeen(w.id), "Marked as seen")}>Seen</Btn>
            </div>
          ))}
        </section>
      )}

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 12 }}>
        <select className="crm-input" aria-label="Person" value={email} onChange={(e) => setEmail(e.target.value)} style={{ minWidth: 230, width: "auto" }}>
          <option value="">Everyone</option>
          {people.map((p) => <option key={p.email} value={p.email}>{p.email}{p.restricted_at ? " · restricted" : ""}</option>)}
        </select>
        {RANGES.map(([id, label]) => <Chip key={id} on={range === id} onClick={() => pickRange(id)}>{label}</Chip>)}
        <input type="date" aria-label="From" className="crm-input" value={from} max={to} onChange={(e) => { if (e.target.value) { setRange("custom"); setDays([e.target.value, to]); } }} style={{ width: 145 }} />
        <span className="crm-mute">to</span>
        <input type="date" aria-label="To" className="crm-input" value={to} min={from} max={istDay()} onChange={(e) => { if (e.target.value) { setRange("custom"); setDays([from, e.target.value]); } }} style={{ width: 145 }} />
      </div>

      {err && <Empty>{err}</Empty>}
      {!summary ? <Loading label="Loading the team…" /> : people.length === 0 ? !err && <Empty>Nobody else is on the team yet. Add people on the Team page.</Empty> : (
        <div style={{ overflowX: "auto", border: `1px solid ${C.line}`, borderRadius: 10, marginBottom: 10 }}>
          <table className="crm-table" style={{ minWidth: 900 }}>
            <thead>
              <tr>
                <th>Person</th><th>Last active</th><th title="Client and partner records opened">Opened</th><th title="Hidden numbers they tapped to see">Numbers shown</th>
                <th>Calls</th><th>WhatsApps</th><th>Flats shared</th><th title="Everything they added, edited or deleted">Changes</th>
                <th title="Of the clients they looked at, how many they called, messaged or updated">Worked on</th><th />
              </tr>
            </thead>
            <tbody>
              {people.map((p) => (
                <tr key={p.email} style={{ background: email === p.email ? C.accentSoft : undefined, opacity: p.role === "left" ? 0.65 : 1 }}>
                  <td>
                    <button type="button" aria-pressed={email === p.email} onClick={() => setEmail(email === p.email ? "" : p.email)} style={{ textAlign: "left", fontWeight: 700, color: C.accent }}>{p.email}</button>
                    <div className="crm-mute" style={{ fontSize: 11 }}>
                      {ROLE(p.role)}{p.cities?.length ? ` · ${p.cities.join(", ")}` : ""}
                      {p.warnings > 0 && <b style={{ color: C.coral }}> · {p.warnings} warning{p.warnings === 1 ? "" : "s"}</b>}
                    </div>
                    {p.restricted_at && <div style={{ fontSize: 11, color: C.coral, fontWeight: 700 }}>Restricted since {when(p.restricted_at)}{p.reason ? ` · ${p.reason}` : ""}</div>}
                  </td>
                  <td className="crm-mute crm-num" style={{ whiteSpace: "nowrap" }}>{p.last_at ? when(p.last_at) : "Never"}</td>
                  {["opened", "numbers", "calls", "whatsapps", "shared", "changes"].map((k) => <td key={k} className="crm-num">{p[k]}</td>)}
                  <td className="crm-num">{p.looked ? `${p.worked} of ${p.looked}` : "—"}</td>
                  <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                    {p.restricted_at
                      ? <Btn sm variant="primary" disabled={busy === p.email} onClick={() => act(p.email, () => reactivateStaff(p.email), `${p.email} can use the CRM again`)}><LockOpen size={12} style={{ flex: "none" }} /> Reactivate</Btn>
                      : p.role !== "left" && <Btn sm variant="danger" disabled={busy === p.email} onClick={() => setAsking(p)}><Lock size={12} style={{ flex: "none" }} /> Restrict</Btn>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {summary?.limits && <Limits key={`${summary.limits.per_hour}-${summary.limits.per_day}`} limits={summary.limits} busy={busy === "limits"} onSave={(h, d) => act("limits", () => saveLimits(h, d), "Warning limits saved")} />}

      <h2 style={{ fontSize: 15, fontWeight: 800, margin: "18px 0 8px" }}>{email || "Everyone"}</h2>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 10 }}>
        <Chip on={group === ALL} onClick={() => setGroup(ALL)}>All · {rows ? rows.length : "…"}</Chip>
        {ACTIVITY_GROUPS.map(([g, label]) => <Chip key={g} on={group === g} onClick={() => { setGroup(group === g ? ALL : g); setLimit(PAGE); }}>{label} · {rows ? counts[g] : "…"}</Chip>)}
      </div>
      {rows === null && <Loading label="Loading their activity…" />}
      {rows && picked.length === 0 && !err && <Empty>Nothing on these days{group !== ALL ? " of this type" : ""}.</Empty>}
      {byDay.map(([day, list]) => (
        <div key={day} style={{ marginBottom: 14 }}>
          <div className="crm-label" style={{ margin: "6px 0" }}>
            {new Date(`${day}T12:00:00+05:30`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" })}
          </div>
          <div className="crm-card" style={{ padding: 0 }}>
            {list.map((r, i) => <Line key={r.id} r={r} first={i === 0} who={!email} />)}
          </div>
        </div>
      ))}
      {picked.length > limit && <Btn onClick={() => setLimit((n) => n + PAGE)}>Show more ({picked.length - limit} left)</Btn>}
      {rows?.length >= 3000 && <div className="crm-mute" style={{ fontSize: 12, marginTop: 8 }}>These are the latest 3,000. Pick fewer days or one person to see older ones.</div>}

      {asking && (
        <RestrictDialog person={asking} busy={busy === asking.email} onClose={() => setAsking(null)}
          onRestrict={async (reason) => { if (await act(asking.email, () => restrictStaff(asking.email, reason), `${asking.email} is out of the CRM`)) setAsking(null); }} />
      )}
      <Toast {...(toast ?? {})} />
    </div>
  );
}

function Line({ r, first, who }) {
  const l = linkFor(r);
  const label = r.label || (r.entity === "record" ? "" : r.entity_id);
  const detail = describeDetail(r);
  const bad = r.kind === "record_deleted" || r.kind === "access_restricted";
  return (
    <div style={{ display: "flex", gap: 10, padding: "8px 10px", borderTop: first ? "none" : `1px solid ${C.lineSoft}`, alignItems: "baseline", flexWrap: "wrap" }}>
      <span className="crm-mute crm-num" style={{ fontSize: 11.5, width: 62, flex: "none" }}>
        {new Date(r.at).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}
      </span>
      {who && <span style={{ width: 130, flex: "none", fontSize: 12, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis" }} title={r.actor}>{r.actor.split("@")[0]}</span>}
      <span className="crm-chip" style={{ pointerEvents: "none", flex: "none", ...(bad ? { color: C.coral, borderColor: C.coral } : {}) }}>{kindLabel(r.kind)}</span>
      <div style={{ flex: "1 1 200px", minWidth: 0, fontSize: 12.5 }}>
        {l?.to ? <Link to={l.to}>{label}</Link> : l?.href ? <a href={l.href} target="_blank" rel="noreferrer">{label}</a> : label}
        {r.city && <span className="crm-mute" style={{ fontSize: 11 }}> · {r.city}</span>}
        {detail && <div className="crm-dim" style={{ fontSize: 12, wordBreak: "break-word" }}>{detail}</div>}
      </div>
    </div>
  );
}

function Limits({ limits, busy, onSave }) {
  const [hour, setHour] = useState(String(limits.per_hour));
  const [day, setDay] = useState(String(limits.per_day));
  const changed = Number(hour) !== limits.per_hour || Number(day) !== limits.per_day;
  const box = (value, set, label) => <input className="crm-input crm-num" type="number" min={5} aria-label={label} value={value} onChange={(e) => set(e.target.value)} style={{ width: 70, padding: "3px 6px" }} />;
  return (
    <form className="crm-mute" style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", fontSize: 12.5 }} onSubmit={(e) => { e.preventDefault(); onSave(Number(hour), Number(day)); }}>
      Warn me when somebody opens {box(hour, setHour, "Records in an hour")} records or numbers in an hour, or {box(day, setDay, "Records in a day")} in a day.
      {changed && <Btn sm variant="primary" type="submit" disabled={busy}>Save</Btn>}
    </form>
  );
}

function RestrictDialog({ person, busy, onClose, onRestrict }) {
  const [reason, setReason] = useState("");
  useEffect(() => {
    const esc = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);
  return (
    <div role="dialog" aria-modal="true" aria-label={`Restrict ${person.email}`} onClick={onClose}
      style={{ position: "fixed", inset: 0, zIndex: 96, background: "rgba(16,34,30,.4)", display: "grid", placeItems: "center", padding: 16 }}>
      <form onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); onRestrict(reason); }}
        style={{ background: C.bg, borderRadius: 12, padding: 18, width: "min(430px, 100%)", display: "grid", gap: 10 }}>
        <b style={{ fontSize: 16, overflowWrap: "anywhere" }}>Restrict {person.email}?</b>
        <p style={{ margin: 0, fontSize: 13, color: C.textDim, lineHeight: 1.55 }}>
          They lose the CRM right away, even if it is open on their screen, until you reactivate them. Their clients stay in their name.
          Their own MovEazy account on the website keeps working.
        </p>
        <input className="crm-input" autoFocus maxLength={300} placeholder="Reason (only you see it, optional)" aria-label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} />
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <Btn type="button" onClick={onClose}>Cancel</Btn>
          <Btn variant="danger" type="submit" disabled={busy}>{busy ? "Restricting…" : "Restrict access"}</Btn>
        </div>
      </form>
    </div>
  );
}
