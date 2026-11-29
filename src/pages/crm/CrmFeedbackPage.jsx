/**
 * CRM → Feedback (moved_in.sql). What closed clients told us on their moved-in
 * page — the averages, who they would recommend, why we lost the ones who
 * closed outside, partner broker scores, every response — and the ₹1,000
 * referral payouts the team pays by hand (the super admin ticks Paid).
 */
import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Copy } from "lucide-react";
import { useCrm } from "./CrmShell";
import { useCityFilter } from "./crmCityFilter";
import { Btn, C, Chip, Empty, Toast, relTime } from "./crmUi";
import { isSuperAdminEmail } from "../../lib/adminAccess";
import { RECOMMEND, fetchFeedbackList, fetchReferralPayouts, lostLabel, markReferralPaid, recommendLabel } from "../../lib/movedIn";

const avg = (v) => (v == null ? "—" : Number(v).toFixed(1));
const inr = (n) => `₹${Number(n || 0).toLocaleString("en-IN")}`;

function Score({ label, value }) {
  return (
    <div className="crm-card" style={{ display: "grid", gap: 2, minWidth: 120, flex: "1 1 120px" }}>
      <span className="crm-label">{label}</span>
      <span className="crm-num" style={{ fontSize: 24, fontWeight: 800, color: C.text }}>{avg(value)}<span className="crm-mute" style={{ fontSize: 12 }}> /5</span></span>
    </div>
  );
}

function Bars({ title, rows, total }) {
  return (
    <div className="crm-card" style={{ display: "grid", gap: 6 }}>
      <span className="crm-label">{title}</span>
      {rows.map(([label, n]) => (
        <div key={label} style={{ display: "grid", gridTemplateColumns: "150px 1fr 40px", alignItems: "center", gap: 8, fontSize: 12.5 }}>
          <span>{label}</span>
          <span style={{ height: 8, borderRadius: 99, background: C.line, overflow: "hidden" }}>
            <span style={{ display: "block", height: "100%", width: `${total ? (100 * n) / total : 0}%`, background: C.accent }} />
          </span>
          <span className="crm-num" style={{ textAlign: "right" }}>{n}</span>
        </div>
      ))}
    </div>
  );
}

function Responses({ city }) {
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");
  const [kind, setKind] = useState("");
  useEffect(() => {
    let alive = true;
    setData(null); setErr("");
    fetchFeedbackList(city).then((d) => alive && setData(d)).catch((e) => alive && setErr(e?.message || "Could not load"));
    return () => { alive = false; };
  }, [city]);

  if (err) return <Empty>{err}</Empty>;
  if (!data) return <Empty>Loading…</Empty>;
  const s = data.summary || {};
  if (!s.count) return <Empty>No feedback yet. Close a client and send their feedback link from the CRM.</Empty>;
  const rec = RECOMMEND.map((r) => [r.label, s.recommend?.[r.id] ?? 0]);
  const lost = Object.entries(s.lost || {}).map(([k, n]) => [lostLabel(k), n]).sort((a, b) => b[1] - a[1]);
  const rows = (data.rows || []).filter((r) => !kind || r.closed_status === kind);

  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        <Score label={`Speed · ${s.count} answers`} value={s.speed} />
        <Score label="Coordination" value={s.coordination} />
        <Score label="Understanding" value={s.understanding} />
        <Score label="Partner brokers" value={s.partner} />
      </div>
      <div style={{ display: "grid", gap: 10, gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))" }}>
        <Bars title="Would recommend" rows={rec} total={s.count} />
        {lost.length > 0 && <Bars title="Closed outside — why not us" rows={lost} total={lost.reduce((a, [, n]) => a + n, 0)} />}
        {(data.partners || []).length > 0 && (
          <div className="crm-card" style={{ display: "grid", gap: 6 }}>
            <span className="crm-label">Partner broker scores</span>
            {data.partners.map((p) => (
              <div key={p.id} className="crm-row" style={{ fontSize: 12.5 }}>
                <span>{p.name || "Partner"}</span>
                <span className="crm-num"><b>{avg(p.avg)}</b>/5 · {p.n}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
        <span className="crm-label">Responses</span>
        <Chip on={!kind} onClick={() => setKind("")}>All</Chip>
        <Chip on={kind === "closed_by_us"} onClick={() => setKind("closed_by_us")}>Closed by us</Chip>
        <Chip on={kind === "closed_outside"} onClick={() => setKind("closed_outside")}>Closed outside</Chip>
      </div>
      {rows.map((r) => (
        <button key={r.client_id} type="button" className="crm-card" onClick={() => navigate(`/crm/clients?client=${r.client_id}`)}
          style={{ textAlign: "left", cursor: "pointer", font: "inherit", display: "grid", gap: 3, fontSize: 12.5 }}>
          <span style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
            <b style={{ color: C.text }}>{r.name || "—"} <span className="crm-mute" style={{ fontWeight: 500 }}>{r.phone} · {r.city}</span></b>
            <span className="crm-mute">{r.closed_status === "closed_by_us" ? "Closed by us" : "Closed outside"} · {relTime(r.submitted_at)}</span>
          </span>
          <span>Speed <b>{r.speed}</b> · Coordination <b>{r.coordination}</b> · Understanding <b>{r.understanding}</b>
            {r.partner_rating ? <> · {r.partner_name || "Partner"} <b>{r.partner_rating}</b></> : null} · Recommends <b>{recommendLabel(r.recommend)}</b></span>
          {r.lost_reason && <span>Why not us: <b>{r.lost_reason === "other" ? r.lost_other || "Other" : lostLabel(r.lost_reason)}</b></span>}
          {r.comment && <span className="crm-mute">“{r.comment}”</span>}
        </button>
      ))}
    </div>
  );
}

function Payouts({ isSuper, onToast }) {
  const navigate = useNavigate();
  const [items, setItems] = useState(null);
  const [err, setErr] = useState("");
  const load = useCallback(() => {
    fetchReferralPayouts().then(setItems).catch((e) => setErr(e?.message || "Could not load"));
  }, []);
  useEffect(() => { load(); }, [load]);
  const mark = async (p, paid) => {
    try { await markReferralPaid(p.id, paid); onToast(paid ? `Marked ${inr(p.amount)} paid` : "Back to pending"); load(); }
    catch (e) { onToast(e?.message || "Could not save", "error"); }
  };
  const copy = async (upi) => { try { await navigator.clipboard.writeText(upi); onToast("UPI copied"); } catch { /* ignore */ } };

  if (err) return <Empty>{err}</Empty>;
  if (!items) return <Empty>Loading…</Empty>;
  if (!items.length) return <Empty>No referral payouts yet. One appears when a referred friend is marked Closed by us.</Empty>;
  const pending = items.filter((p) => p.status === "pending");
  return (
    <div style={{ display: "grid", gap: 10 }}>
      <p className="crm-mute" style={{ margin: 0, fontSize: 12.5 }}>
        {pending.length} pending · {inr(pending.reduce((a, p) => a + Number(p.amount), 0))} to pay. Pay by UPI, then tick Paid{isSuper ? "" : " (super admin)"}.
      </p>
      {items.map((p) => (
        <div key={p.id} className="crm-card" style={{ display: "grid", gap: 4, fontSize: 12.5 }}>
          <span style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
            <b style={{ color: C.text, cursor: "pointer" }} onClick={() => navigate(`/crm/clients?client=${p.referrer_id}`)}>
              {inr(p.amount)} → {p.referrer_name || "—"} <span className="crm-mute" style={{ fontWeight: 500 }}>{p.referrer_phone}</span>
            </b>
            <span style={{ fontWeight: 700, color: p.status === "paid" ? C.accent : C.gold }}>
              {p.status === "paid" ? `Paid ${relTime(p.paid_at)}` : "Pending"}
            </span>
          </span>
          <span className="crm-mute">
            Friend: <span style={{ cursor: "pointer", textDecoration: "underline" }} onClick={() => navigate(`/crm/clients?client=${p.friend_id}`)}>{p.friend_name || "—"}</span>
            {" "}· closed {relTime(p.created_at)} · {p.city}
          </span>
          <span style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            {p.upi ? (
              <><span>UPI <b>{p.upi}</b></span><Btn sm onClick={() => copy(p.upi)}><Copy size={12} /> Copy</Btn></>
            ) : <span className="crm-mute">No UPI yet: their moved-in page asks for it</span>}
            {isSuper && (p.status === "pending"
              ? <Btn sm variant="primary" onClick={() => mark(p, true)}>Mark paid</Btn>
              : <Btn sm onClick={() => mark(p, false)}>Undo paid</Btn>)}
          </span>
        </div>
      ))}
    </div>
  );
}

export default function CrmFeedbackPage() {
  const crm = useCrm();
  const cf = useCityFilter();
  const city = cf.all ? null : cf.city;
  const [tab, setTab] = useState("responses");
  const [toast, setToast] = useState(null);
  const onToast = (message, tone = "ok") => { setToast({ message, tone }); setTimeout(() => setToast(null), 2600); };
  const isSuper = isSuperAdminEmail(crm?.access?.email || crm?.user?.email);

  return (
    <div className="crm-col crm-scroll" style={{ flex: 1 }}>
      <div className="crm-colhead">
        <span className="crm-label">Feedback</span>
        <Chip on={tab === "responses"} onClick={() => setTab("responses")}>Responses</Chip>
        <Chip on={tab === "payouts"} onClick={() => setTab("payouts")}>Referral payouts</Chip>
      </div>
      <div style={{ padding: "14px 16px", display: "grid", gap: 12 }}>
        {tab === "responses" ? <Responses city={city} /> : <Payouts isSuper={isSuper} onToast={onToast} />}
      </div>
      <Toast {...(toast ?? {})} />
    </div>
  );
}
