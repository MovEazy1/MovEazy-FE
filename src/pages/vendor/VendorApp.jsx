/**
 * MovEazy Vendor — vendor.moveazy.co.in, the local agreement shop's app.
 *
 *   /            Create New Agreement, and a section for each stage:
 *                Pending → In progress → Completed, Renewals due, Online requests
 *   /new         the form (AgreementForm.jsx)
 *   /a/:id       one agreement: send it, print it, edit it, mark it completed
 *   /a/:id/edit · /copy (same flat, next tenant) · /renew (same people, new term)
 *
 * The shop's own agreements are printed in its own format and signed on paper
 * (rent_shop_agreements.sql). Paid requests from the MovEazy apps arrive under
 * Online requests and are e-signed (rent_agreements.sql).
 *
 * A shop is a row in rent_vendors with their Google email (CRM → Rent
 * agreements). Anyone else sees a holding screen.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Navigate, Route, Routes, useNavigate, useParams } from "react-router-dom";
import { Check, Copy, Download, Pencil, Plus, Printer, RefreshCw } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { RentStyles, StatusBadge } from "../../components/rent/rentUi";
import AgreementPaper, { usePdf } from "../../components/rent/AgreementPaper";
import AgreementForm from "./AgreementForm";
import { copyForm, emptyShopForm, formFromAgreement, renewForm } from "../../lib/agreementDoc";
import {
  fetchShopCounts, fetchVendorMe, fetchVendorQueue, fetchVendorAgreement, shopStep, shareUrl, waShareAgreement,
  uploadStampedPdf, vendorRecordUpload, vendorFlag, signedDocUrl, waShareSign, signUrl, fmtINR, fmtDate, ROLE_LABEL,
} from "../../lib/rentAgreements";
import logo from "../../assets/logo/moveazy-logo-mint-light.png";

const TABS = [
  { key: "created", label: "Pending", empty: "No pending agreements. Ones you make wait here until you send them." },
  { key: "signing", label: "In progress", empty: "Nothing waiting for signatures." },
  { key: "done", label: "Completed", empty: "No completed agreements yet." },
  { key: "renewals", label: "Renewals due", empty: "No agreement is ending in the next 30 days." },
  { key: "requests", label: "Online requests", empty: "No online requests right now." },
];
const TAB_KEY = "mz_vendor_tab";
const startTab = () => { try { const t = sessionStorage.getItem(TAB_KEY); return TABS.some((x) => x.key === t) ? t : "created"; } catch { return "created"; } };

const words = (e) => (/fetch|network/i.test(e?.message || "") ? "No internet. Check and try again." : e?.message || "Something went wrong. Try again.");
const partyOf = (a, role) => (a.parties || []).find((p) => p.role === role);
/** 4-4-4: online requests keep it as it was typed. */
const aadhaar = (n) => String(n || "").replace(/\D/g, "").replace(/(\d{4})(?=\d)/g, "$1 ");
/** What the printed agreement is drawn from. */
const docOf = (a) => ({ ...a, tenant_aadhaar: aadhaar(a.tenant_aadhaar), owner_name: partyOf(a, "owner")?.name, tenant_name: partyOf(a, "tenant")?.name });

export default function VendorApp() {
  const { user, loading, loginWithGoogle, logout } = useAuth();
  const [vendor, setVendor] = useState(undefined); // undefined = loading, null = not a shop
  const [err, setErr] = useState("");
  const uid = user?.uid;

  const check = useCallback(() => {
    setErr("");
    fetchVendorMe().then((v) => setVendor(v || null), (e) => setErr(words(e)));
  }, []);
  useEffect(() => { if (uid) check(); }, [uid, check]);

  if (loading) return <Shell><div className="ra-muted">Loading…</div></Shell>;
  if (!user) return (
    <Shell>
      <h1 className="ra-h">Rent agreements for your shop</h1>
      <div className="ra-sub">Sign in with your registered Google account.</div>
      <button type="button" className="ra-btn primary vd-big" onClick={() => loginWithGoogle()}>Sign in with Google</button>
    </Shell>
  );
  if (vendor === undefined) return (
    <Shell onOut={logout}>
      {err ? <><div className="ra-err">{err}</div><button type="button" className="ra-btn ghost" onClick={check}>Try again</button></> : <div className="ra-muted">Checking your access…</div>}
    </Shell>
  );
  if (!vendor) return (
    <Shell onOut={logout}>
      <h1 className="ra-h">Not a registered shop</h1>
      <div className="ra-sub">This account ({user.email}) isn’t set up as a MovEazy agreement shop. Ask the MovEazy team to add you.</div>
    </Shell>
  );

  return (
    <Shell name={vendor.name} onOut={logout}>
      <Routes>
        <Route path="/" element={<Lists />} />
        <Route path="/new" element={<NewForm city={vendor.city} />} />
        <Route path="/a/:id" element={<Detail />} />
        <Route path="/a/:id/:how" element={<FromSaved />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Shell>
  );
}

/* ── The sections ──────────────────────────────────────────────────────────── */

function Lists() {
  const go = useNavigate();
  const [tab, setTab] = useState(startTab);
  const [counts, setCounts] = useState({});
  const [got, setGot] = useState({ key: "", rows: null });
  const [q, setQ] = useState("");
  const [err, setErr] = useState("");
  const s = q.trim().toLowerCase();
  // Searching looks through every section.
  const key = s ? "all" : tab;

  useEffect(() => { fetchShopCounts().then(setCounts, () => {}); }, []);
  useEffect(() => {
    let alive = true;
    setErr("");
    fetchVendorQueue(key === "all" ? null : key).then(
      (rows) => alive && setGot({ key, rows }),
      (e) => { if (alive) { setErr(words(e)); setGot({ key, rows: [] }); } });
    return () => { alive = false; };
  }, [key]);

  const pick = (k) => { setTab(k); setQ(""); try { sessionStorage.setItem(TAB_KEY, k); } catch { /* private window */ } };
  const rows = got.key === key ? got.rows : null;
  const list = useMemo(() => (!s || !rows ? rows : rows.filter((a) =>
    [a.details?.address, a.city, ...(a.parties || []).flatMap((p) => [p.name, p.mobile])].join(" ").toLowerCase().includes(s))), [rows, s]);

  return (
    <>
      <button type="button" className="ra-btn primary vd-big" onClick={() => go("/new")}><Plus size={20} /> Create New Agreement</button>
      <input className="ra-input vd-search" type="search" aria-label="Search" placeholder="Search a name or address" value={q} onChange={(e) => setQ(e.target.value)} />
      {!s && (
        <div className="vd-tabs" role="tablist" aria-label="Agreements by stage">
          {TABS.map((t) => (
            <button type="button" role="tab" key={t.key} aria-selected={tab === t.key} className={tab === t.key ? "on" : ""} onClick={() => pick(t.key)}>
              {t.label}{counts[t.key] > 0 && <b>{counts[t.key]}</b>}
            </button>
          ))}
        </div>
      )}
      {err && <div className="ra-err" role="alert">{err}</div>}
      {!list ? <div className="ra-muted vd-pad">Loading…</div>
        : !list.length ? !err && <div className="ra-card ra-muted">{s ? "Nothing found." : TABS.find((t) => t.key === tab).empty}</div>
          : list.map((a) => (
            <button type="button" key={a.id} className="ra-card vd-item" onClick={() => go(`/a/${a.id}`)}>
              <span className="ra-row"><b>{partyOf(a, "tenant")?.name || "Tenant"}</b>
                {tab === "renewals" && !s ? <span className="vd-due">Ends {fmtDate(a.renewal_date)}</span> : (s || a.source === "online") && <StatusBadge status={a.status} />}</span>
              <span className="vd-addr">{a.details?.address || a.city}</span>
              <span className="ra-muted">{fmtINR(a.rent)} a month · from {fmtDate(a.start_date)}{partyOf(a, "owner")?.name ? ` · Owner ${partyOf(a, "owner").name}` : ""}</span>
            </button>
          ))}
    </>
  );
}

/* ── The form, new or from a saved one ─────────────────────────────────────── */

function NewForm({ city }) {
  const go = useNavigate();
  const [start] = useState(() => emptyShopForm(city || undefined));
  return <AgreementForm start={start} title="New agreement" onBack={() => go("/", { replace: true })} onSaved={(a) => go(`/a/${a.id}`, { replace: true })} />;
}

const HOW = {
  edit: { make: formFromAgreement, title: "Edit agreement" },
  copy: { make: copyForm, title: "New tenant, same flat" },
  renew: { make: renewForm, title: "Renew agreement" },
};

function FromSaved() {
  const { id, how } = useParams();
  const go = useNavigate();
  const { a, err } = useAgreement(id);
  const [start, setStart] = useState(null);
  const mode = HOW[how];
  useEffect(() => { if (a && mode) setStart(mode.make(a)); }, [a, mode]);
  if (!mode) return <Navigate to={`/a/${id}`} replace />;
  if (!start) return err ? <div className="ra-err">{err}</div> : <div className="ra-muted vd-pad">Loading…</div>;
  return <AgreementForm start={start} title={mode.title} onBack={() => go(`/a/${id}`, { replace: true })} onSaved={(x) => go(`/a/${x.id}`, { replace: true })} />;
}

function useAgreement(id) {
  const [a, setA] = useState(null);
  const [err, setErr] = useState("");
  const load = useCallback(() => fetchVendorAgreement(id).then(setA, (e) => setErr(words(e))), [id]);
  useEffect(() => { load(); }, [load]);
  return { a, setA, err, setErr, load };
}

/* ── One agreement ─────────────────────────────────────────────────────────── */

function Detail() {
  const { id } = useParams();
  const go = useNavigate();
  const { a, setA, err, setErr, load } = useAgreement(id);
  const [busy, setBusy] = useState(false);
  const doc = useMemo(() => (a ? docOf(a) : null), [a]);

  const back = <button type="button" className="vd-back" onClick={() => go("/")}>← All agreements</button>;
  if (!a) return <>{back}{err ? <div className="ra-err">{err}</div> : <div className="ra-muted vd-pad">Loading…</div>}</>;

  const online = a.source === "online";
  const done = a.status === "completed";
  const ending = done && !a.renewed && a.renewal_date && new Date(a.renewal_date) - Date.now() < 30 * 86400000;
  const step = async (name, ask) => {
    if (busy || (ask && !window.confirm(ask))) return;
    setBusy(true); setErr("");
    try { const x = await shopStep(a.id, name); if (name === "cancel") go("/", { replace: true }); else setA(x); }
    catch (e) { setErr(words(e)); } finally { setBusy(false); }
  };
  // The first time its link goes out it moves to In progress.
  const shared = () => { if (!online && a.status === "created") shopStep(a.id, "share").then(setA, () => {}); };

  return (
    <>
      {back}
      <div className="ra-row vd-title"><h1 className="ra-h">{partyOf(a, "tenant")?.name || "Tenant"}</h1><StatusBadge status={a.status} /></div>
      <div className="ra-sub">{a.details?.address || a.city}<br />{fmtINR(a.rent)} a month · {fmtDate(a.start_date)} to {fmtDate(a.renewal_date)}{a.edited_at ? ` · Updated ${fmtDate(a.edited_at)}` : ""}</div>
      {err && <div className="ra-err" role="alert">{err}</div>}

      {ending && <button type="button" className="ra-btn primary vd-big" onClick={() => go(`/a/${a.id}/renew`)}><RefreshCw size={18} /> Renew{Number(a.details?.increment_pct) ? ` with ${a.details.increment_pct}% more rent` : ""}</button>}

      {online ? <OnlineSteps a={a} setErr={setErr} reload={load} onEdit={() => go(`/a/${a.id}/edit`)} /> : (
        <>
          <section className="ra-card">
            <h2 className="vd-h2">Send “View your agreement”</h2>
            {["tenant", "owner", "broker"].map((r) => partyOf(a, r)).filter(Boolean).map((p) => (
              <Person key={p.role} p={p} note={p.seen_at ? `Opened ${fmtDate(p.seen_at)}` : "Not opened yet"} seen={p.seen_at}
                wa={waShareAgreement(p, a)} link={shareUrl(p.sign_token)} onSent={shared} />
            ))}
          </section>
          {!done && <button type="button" className="ra-btn primary vd-big" disabled={busy} onClick={() => step("complete", "Has everyone signed on paper? This moves it to Completed.")}>Mark completed</button>}
        </>
      )}

      {(!online || a.details?.owner) && <Paper doc={doc} />}

      <div className="vd-acts">
        {!online && <button type="button" className="ra-btn ghost" onClick={() => go(`/a/${a.id}/edit`)}><Pencil size={16} /> Edit details</button>}
        <button type="button" className="ra-btn ghost" onClick={() => go(`/a/${a.id}/copy`)}><Copy size={16} /> Copy for a new tenant</button>
      </div>
      {!online && !done && <button type="button" className="vd-link vd-cancel" disabled={busy} onClick={() => step("cancel", "Cancel this agreement? Its link will stop working.")}>Cancel this agreement</button>}
    </>
  );
}

function Person({ p, note, seen, wa, link, onSent }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 2000); }
    catch { window.prompt("Copy this link", link); }
    onSent?.();
  };
  // window.open, not a link: the number lock looks up the real number on the way.
  const send = () => { window.open(wa, "_blank"); onSent?.(); };
  return (
    <div className="vd-person">
      <span><b>{p.name || ROLE_LABEL[p.role]}</b><small>{ROLE_LABEL[p.role]} · <i className={seen ? "yes" : ""}>{note}</i></small></span>
      <button type="button" className="ra-btn wa" onClick={send}>WhatsApp</button>
      <button type="button" className="ra-btn ghost" onClick={copy} aria-label="Copy link" title="Copy link">{copied ? <Check size={18} /> : <Copy size={18} />}</button>
    </div>
  );
}

/** Print and PDF, with the agreement itself under them. */
function Paper({ doc }) {
  const { make, busy, error } = usePdf(doc);
  const [stamp, setStamp] = useState(false);
  return (
    <section className="ra-card">
      <div className="vd-acts vd-acts--top">
        <button type="button" className="ra-btn dark" disabled={Boolean(busy)} onClick={() => make({ print: true, stampSpace: stamp })}><Printer size={16} /> {busy === "print" ? "Opening…" : "Print"}</button>
        <button type="button" className="ra-btn ghost" disabled={Boolean(busy)} onClick={() => make()}><Download size={16} /> {busy === "save" ? "Making…" : "Download PDF"}</button>
      </div>
      <label className="vd-switch"><input type="checkbox" role="switch" checked={stamp} onChange={(e) => setStamp(e.target.checked)} /><i /><span>Printing on stamp paper: leave the top of page 1 empty</span></label>
      {error && <div className="ra-err" role="alert">{error}</div>}
      <AgreementPaper doc={doc} />
    </section>
  );
}

/** A paid request from the MovEazy apps: check the details, upload the stamped PDF, both e-sign. */
function OnlineSteps({ a, setErr, reload, onEdit }) {
  const [busy, setBusy] = useState(false);
  const [docUrl, setDocUrl] = useState("");
  useEffect(() => {
    let alive = true;
    if (a.document_path) signedDocUrl(a.document_path).then((u) => alive && setDocUrl(u));
    return () => { alive = false; };
  }, [a.document_path]);
  const run = async (fn) => {
    setBusy(true); setErr("");
    try { await fn(); await reload(); } catch (e) { setErr(words(e)); } finally { setBusy(false); }
  };
  const upload = (file) => file && run(async () => {
    const { path, name } = await uploadStampedPdf(a.id, file);
    await vendorRecordUpload(a.id, path, name);
  });
  const d = a.details || {};
  const had = a.status !== "with_vendor";
  const edit = () => { if (!had || window.confirm("Changing the details removes the uploaded PDF and any signatures. You will upload it again. Continue?")) onEdit(); };
  const facts = [
    ["Deposit", fmtINR(a.deposit)], ["Aadhaar", aadhaar(a.tenant_aadhaar)], ["Owner's address", d.owner_address], ["Flat type", d.flat_type], ["Furnishing", d.furnishing],
    ["Maintenance", d.maintenance === "extra" ? `Extra ${fmtINR(d.maintenance_amount)}` : "Included"],
    ["Notice / lock-in", `${d.notice_months || "—"} / ${d.lock_in_months || "—"} months`], ["Increase / due day", `${d.increment_pct || "—"}% / ${d.rent_due_day || "—"}`],
    ["Tenant pays", (d.utilities || []).join(", ")], ["Parking", d.parking], ["Pets", d.pets ? "Allowed" : "Not allowed"],
    ["Living there", (d.occupants || []).map((o) => [o.name, o.relation, o.age].filter(Boolean).join(", ")).join("; ")],
  ].filter(([, v]) => v);
  return (
    <>
      <section className="ra-card">
        <h2 className="vd-h2">1. Check the details</h2>
        {["owner", "tenant"].map((r) => partyOf(a, r)).filter(Boolean).map((p) => (
          <p key={p.role} className="vd-who"><b>{ROLE_LABEL[p.role]}: {p.name || "—"}</b><span className="ra-muted">{p.mobile || "—"}</span>{p.email && <span className="ra-muted">{p.email}</span>}</p>
        ))}
        {facts.map(([k, v]) => <div key={k} className="ra-row vd-fact"><span className="ra-muted">{k}</span><b>{v}</b></div>)}
        <button type="button" className="ra-btn ghost" style={{ marginTop: 10 }} onClick={edit}><Pencil size={16} /> {d.owner ? "Edit details" : "Complete the details and make the agreement"}</button>
      </section>
      <section className="ra-card">
        <h2 className="vd-h2">2. Upload the stamped PDF</h2>
        {a.has_document && <div className="ra-ok">{a.document_name} {docUrl && <a href={docUrl} target="_blank" rel="noreferrer">View</a>}</div>}
        <label className={`ra-btn ${a.has_document ? "ghost" : "primary"} vd-file`}>
          {busy ? "Please wait…" : a.has_document ? "Replace PDF" : "Upload stamped PDF"}
          <input type="file" accept="application/pdf,image/*" hidden disabled={busy} onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ""; }} />
        </label>
        <div className="vd-checks">
          <label><input type="checkbox" checked={Boolean(a.stamped)} disabled={busy} onChange={() => run(() => vendorFlag(a.id, !a.stamped))} /> Stamped</label>
          <label><input type="checkbox" checked={Boolean(a.registered)} disabled={busy} onChange={() => run(() => vendorFlag(a.id, undefined, !a.registered))} /> Registered</label>
        </div>
      </section>
      {a.has_document && (
        <section className="ra-card">
          <h2 className="vd-h2">3. Owner and tenant e-sign</h2>
          {["owner", "tenant"].map((r) => partyOf(a, r)).filter(Boolean).map((p) => (p.signed || !p.sign_token
            ? <div key={p.role} className="vd-person"><span><b>{p.name}</b><small>{ROLE_LABEL[p.role]} · <i className={p.signed ? "yes" : ""}>{p.signed ? `Signed ${fmtDate(p.signed_at)}` : "Not signed yet"}</i></small></span></div>
            : <Person key={p.role} p={p} note="Not signed yet" wa={waShareSign(p, a)} link={signUrl(p.sign_token)} />))}
        </section>
      )}
    </>
  );
}

/* ── The frame ─────────────────────────────────────────────────────────────── */

function Shell({ children, name, onOut }) {
  return (
    <div className="vd">
      <RentStyles />
      <style>{CSS}</style>
      <header className="vd-head">
        <img src={logo} alt="MovEazy" height="24" />
        <b>{name}</b>
        {onOut && <button type="button" className="vd-link" onClick={() => onOut()}>Sign out</button>}
      </header>
      <main className="vd-in">{children}</main>
      <footer className="vd-foot"><a href="https://www.moveazy.co.in/terms#rent-agreements" target="_blank" rel="noreferrer">Terms</a> · <a href="https://www.moveazy.co.in/privacy#rent-agreements" target="_blank" rel="noreferrer">Privacy</a></footer>
    </div>
  );
}

const CSS = `
.vd{min-height:100vh;background:#F4F2ED;color:#111827;display:flex;flex-direction:column}
.vd-head{display:flex;align-items:center;gap:12px;padding:12px 16px;background:#fff;border-bottom:1px solid #e5e7eb}
.vd-head img{height:24px;width:auto}.vd-head b{margin-left:auto;font-size:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.vd-in{width:100%;max-width:760px;box-sizing:border-box;margin:0 auto;padding:16px 14px 40px;flex:1}
.vd-foot{text-align:center;font-size:12.5px;color:#6b7280;padding:14px}.vd-foot a{color:inherit}
.vd .ra-btn{display:inline-flex;align-items:center;justify-content:center;gap:7px;min-height:44px;box-sizing:border-box}
.vd .ra-btn.dark{background:#04211D;color:#fff}
.vd .ra-btn.ghost{background:#EFEDE7}
.vd-big.ra-btn{width:100%;font-size:17px;min-height:54px;border-radius:14px}
.vd .ra-input,.vd .ra-select{font-size:16px;min-height:44px;font-family:inherit;color:#111827}
.vd textarea.ra-input{resize:vertical}
.vd-search.ra-input{margin:12px 0 10px;border-radius:12px}
.vd-tabs{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 4px}
.vd-tabs button{flex:none;border:1px solid #d9d5cb;background:#fff;color:#374151;border-radius:999px;padding:9px 12px;font-family:inherit;font-weight:600;font-size:14px;line-height:1.2;cursor:pointer;display:flex;gap:7px;align-items:center}
.vd-tabs button.on{background:#04211D;border-color:#04211D;color:#fff}
.vd-tabs b{font-size:12px;background:#E7F6F0;color:#065f46;border-radius:999px;padding:2px 7px}
.vd-item{display:block;width:100%;text-align:left;font:inherit;color:inherit;cursor:pointer}
.vd-item b{font-size:16px}.vd-item>span{margin:0 0 3px}.vd-item>span:not(.ra-row){display:block}
.vd-addr{font-size:14px}.vd-due{font-size:13px;font-weight:700;color:#B45309}
.vd-back,.vd-link{border:0;background:none;padding:8px 0;font-family:inherit;font-weight:600;font-size:14px;line-height:1.2;color:#0B6353;cursor:pointer}
.vd-head .vd-link{color:#6b7280;font-weight:500;flex:none}
.vd-pad{padding:20px 4px}.vd-title{align-items:flex-start}
.vd-h2,.vf-card h2{font-size:16px;margin:0 0 8px}
.vf-card h2 small{font-weight:500;color:#6b7280;font-size:13px;margin-left:8px}
.vd-person{display:flex;align-items:center;gap:8px;padding:10px 0;border-top:1px solid #f0eee8;flex-wrap:wrap}
.vd-person>span{flex:1 1 120px;min-width:0}.vd-person small{display:block;color:#6b7280;font-size:13px}
.vd-person i{font-style:normal}.vd-person i.yes{color:#047857;font-weight:600}
.vd-acts{display:flex;gap:8px;flex-wrap:wrap;margin-top:6px}.vd-acts .ra-btn{flex:1 1 150px}
.vd-acts--top{margin:0 0 4px}
.vd-switch{display:flex;align-items:center;gap:10px;padding:10px 0 14px;font-size:14px;cursor:pointer}
.vd-switch input{position:absolute;opacity:0;width:1px;height:1px}
.vd-switch i{flex:none;width:42px;height:24px;border-radius:999px;background:#cfcabd;position:relative;transition:background .15s}
.vd-switch i::after{content:"";position:absolute;top:3px;left:3px;width:18px;height:18px;border-radius:50%;background:#fff;transition:transform .15s}
.vd-switch input:checked+i{background:#0E9F6E}.vd-switch input:checked+i::after{transform:translateX(18px)}
.vd-switch input:focus-visible+i{outline:2px solid #04211D;outline-offset:2px}
.vd-cancel{display:block;margin:14px auto 0;color:#B91C1C}
.vd-who{margin:0 0 10px;display:grid;gap:1px;justify-items:start}.vd-fact{padding:3px 0;font-size:14px}.vd-fact b{text-align:right;font-weight:600}
.vd-checks{display:flex;gap:20px;margin-top:12px;font-size:14px}.vd-checks label{display:flex;gap:7px;align-items:center;cursor:pointer}.vd-checks input{width:18px;height:18px}
.ra-field em{font-style:normal;font-weight:400;color:#8b8f98}
.vf-name{display:grid;grid-template-columns:84px 1fr 70px;gap:8px}.vf-rel{display:grid;grid-template-columns:84px 1fr;gap:8px}
.vd .ra-grid2{grid-template-columns:minmax(0,1fr) minmax(0,1fr);align-items:start}
.vf-bad .ra-input{border-color:#DC2626;background:#FFF7F7}.vf-msg{display:block;color:#B91C1C;font-size:12.5px;margin-top:3px}
.vf-more{display:flex;width:100%;align-items:center;justify-content:space-between;border:0;background:none;padding:2px 0;font:inherit;color:inherit;text-align:left;cursor:pointer}
.vf-more b{font-size:16px}.vf-more small{display:block;color:#6b7280;font-size:13px}.vf-more i{font-style:normal;font-size:24px;color:#6b7280}
.vf-fit{display:grid;grid-template-columns:1fr 74px;gap:8px;margin-bottom:6px}
.vf-save{position:sticky;bottom:0;padding:10px 0 12px;background:linear-gradient(transparent,#F4F2ED 26%)}`;
