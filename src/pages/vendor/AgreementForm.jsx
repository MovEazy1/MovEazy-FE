/**
 * The shop's form: a few details in, the agreement out (lib/agreementDoc.js).
 * Everything the format needs beyond the flat, the people and the rent is
 * already filled in, under "More terms".
 */
import { useEffect, useRef, useState } from "react";
import CitySelect from "../../components/city/CitySelect";
import { FLAT_TYPES, RELATIONS, ROOMS, TITLES, checkShopForm, toShopPayload } from "../../lib/agreementDoc";
import { saveShopAgreement } from "../../lib/rentAgreements";

const RELATION_FOR = { "Mr.": "S/o.", "Mrs.": "W/o.", "Ms.": "D/o." };
const MORE = ["made_at", "made_on", "rooms", "fittings", "duration_months"];
const digits = (v) => v.replace(/\D/g, "");
const at = (o, path) => path.split(".").reduce((x, k) => x?.[k], o);

/**
 * Leaving a filled form asks first: the page's own Back, the phone's back
 * button, and closing the tab. → leave(go): run go() once it's settled.
 */
function useLeaveGuard(dirty) {
  const trap = useRef(false);
  const off = useRef(false);
  useEffect(() => {
    if (!dirty) return undefined;
    // One extra step in the history, so the phone's back button lands here first.
    if (!trap.current) { window.history.pushState(window.history.state, "", window.location.href); trap.current = true; }
    const pop = () => {
      if (off.current) return;
      if (window.confirm("Leave without saving? What you typed will be lost.")) { off.current = true; trap.current = false; window.history.back(); }
      else window.history.pushState(window.history.state, "", window.location.href);
    };
    const unload = (e) => { if (!off.current) e.preventDefault(); };
    window.addEventListener("popstate", pop);
    window.addEventListener("beforeunload", unload);
    return () => { window.removeEventListener("popstate", pop); window.removeEventListener("beforeunload", unload); };
  }, [dirty]);
  return (go) => {
    off.current = true;
    if (!trap.current) { go(); return; }
    trap.current = false;
    window.addEventListener("popstate", () => setTimeout(go), { once: true });
    window.history.back();
  };
}

export default function AgreementForm({ start, title, onBack, onSaved }) {
  const [f, setF] = useState(start);
  const [errs, setErrs] = useState({});
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [fail, setFail] = useState("");
  const box = useRef(null);
  const dirty = f !== start;
  const leave = useLeaveGuard(dirty);
  const online = f.source === "online";

  const set = (path, v) => {
    const [k, sub] = path.split(".");
    setF((p) => ({ ...p, [k]: sub ? { ...p[k], [sub]: v } : v }));
    if (errs[path]) setErrs((e) => { const n = { ...e }; delete n[path]; return n; });
  };
  const c = { f, errs, set };

  const save = async (e) => {
    e.preventDefault();
    if (busy) return;
    const bad = checkShopForm(f);
    setErrs(bad);
    setFail("");
    if (Object.keys(bad).length) {
      if (MORE.some((k) => bad[k])) setMore(true);
      setTimeout(() => {
        const el = box.current?.querySelector(".vf-bad");
        el?.scrollIntoView({ block: "center", behavior: "smooth" });
        el?.querySelector("input,select,textarea")?.focus({ preventScroll: true });
      }, 60);
      return;
    }
    setBusy(true);
    try {
      const a = await saveShopAgreement(toShopPayload(f));
      leave(() => onSaved(a));
    } catch (x) {
      setFail(/fetch|network/i.test(x?.message || "") ? "No internet. Nothing is lost: tap Save again." : x?.message || "Couldn't save. Try again.");
      setBusy(false);
    }
  };

  const setFit = (i, patch) => set("fittings", f.fittings.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  return (
    <form ref={box} onSubmit={save} autoComplete="off" noValidate>
      <button type="button" className="vd-back" onClick={() => { if (!dirty || window.confirm("Leave without saving? What you typed will be lost.")) leave(onBack); }}>← Back</button>
      <h1 className="ra-h">{title}</h1>

      <Card title="Flat">
        <Two>
          <In c={c} k="flat_no" label="Flat / house no." placeholder="No. 14" />
          <In c={c} k="floor" label="Floor" placeholder="Ground Floor" />
        </Two>
        <In c={c} k="building" label="Building" optional />
        <In c={c} k="street" label="Street / cross / main" placeholder="Temple Street, 6th Sector" />
        <Two>
          <In c={c} k="area" label="Area" placeholder="HSR Layout" />
          <In c={c} k="pincode" label="Pincode" num max={6} />
        </Two>
        <Two>
          <Box label="City"><CitySelect className="ra-select" value={f.city} onChange={(v) => set("city", v)} /></Box>
          <Box label="Flat type">
            <select className="ra-select" value={f.flat_type} onChange={(e) => setF((p) => ({ ...p, flat_type: e.target.value, rooms: ROOMS[e.target.value] || p.rooms }))}>
              {[...new Set([...FLAT_TYPES, f.flat_type])].map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </Box>
        </Two>
        <In c={c} k="map_link" label="Google Maps link" optional placeholder="Paste the flat's exact pin" type="url" />
      </Card>

      <Person c={c} role="owner" title="Owner" address="Owner's address" />
      <Person c={c} role="tenant" title="Tenant" address="Permanent address">
        <In c={c} k="tenant.aadhaar" label="Aadhaar number" optional mode="numeric" max={14} placeholder="1234 5678 9012" />
      </Person>

      {!online && (
        <Card title="Broker" note="Leave empty if there is none">
          <In c={c} k="broker.name" label="Name" optional />
          <Two>
            <In c={c} k="broker.mobile" label="Mobile" optional type="tel" />
            <In c={c} k="broker.email" label="Email" optional type="email" />
          </Two>
        </Card>
      )}

      <Card title="Rent">
        <Two>
          <In c={c} k="rent" label="Monthly rent (₹)" num max={8} />
          <In c={c} k="deposit" label="Deposit (₹)" num max={9} />
        </Two>
        <Two>
          <In c={c} k="start_date" label="Start date" type="date" />
          <In c={c} k="duration_months" label="Months" num max={3} />
        </Two>
      </Card>

      <section className="ra-card vf-card">
        <button type="button" className="vf-more" aria-expanded={more} onClick={() => setMore((m) => !m)}>
          <span><b>More terms</b><small>Already filled. Open only to change.</small></span><i>{more ? "−" : "+"}</i>
        </button>
        {more && (
          <div>
            <Two>
              <In c={c} k="increment_pct" label="Rent increase (%)" mode="decimal" max={5} />
              <In c={c} k="rent_due_day" label="Rent due day" num max={2} />
            </Two>
            <Two>
              <In c={c} k="notice_months" label="Notice (months)" num max={2} />
              <In c={c} k="repaint_months" label="Painting (months of rent)" num max={1} />
            </Two>
            <Two>
              <Box label="Maintenance">
                <select className="ra-select" value={f.maintenance} onChange={(e) => set("maintenance", e.target.value)}>
                  <option value="extra">Not in the rent</option><option value="included">Included in rent</option>
                </select>
              </Box>
              {f.maintenance === "extra" && <In c={c} k="maintenance_amount" label="Maintenance (₹ a month)" optional num max={7} />}
            </Two>
            <Two>
              <In c={c} k="made_on" label="Agreement date" type="date" />
              <In c={c} k="made_at" label="Made at" optional placeholder="City" />
            </Two>
            <In c={c} k="rooms" label="Rooms" />
            <Box label="Fittings" error={errs.fittings}>
              {f.fittings.map((x, i) => (
                <div key={i} className="vf-fit">
                  <input className="ra-input" aria-label="Fitting" value={x.name} maxLength={60} onChange={(e) => setFit(i, { name: e.target.value })} />
                  <input className="ra-input" aria-label={`How many: ${x.name}`} value={x.qty} maxLength={3} inputMode="numeric" onChange={(e) => setFit(i, { qty: digits(e.target.value) })} />
                </div>
              ))}
              <button type="button" className="vd-link" onClick={() => set("fittings", [...f.fittings, { name: "", qty: "1" }])}>+ Add a fitting</button>
            </Box>
          </div>
        )}
      </section>

      <div className="vf-save">
        {fail && <div className="ra-err" role="alert">{fail}</div>}
        {!fail && Object.keys(errs).length > 0 && <div className="ra-err" role="alert">Please check the boxes marked in red.</div>}
        <button type="submit" className="ra-btn primary vd-big" disabled={busy}>{busy ? "Saving…" : f.id ? "Save changes" : "Create agreement"}</button>
      </div>
    </form>
  );
}

function Person({ c, role, title, address, children }) {
  const p = c.f[role];
  return (
    <Card title={title}>
      <div className="vf-name">
        <Box label="Title">
          <select className="ra-select" value={p.title} onChange={(e) => { c.set(`${role}.title`, e.target.value); c.set(`${role}.relation`, RELATION_FOR[e.target.value]); }}>
            {TITLES.map((t) => <option key={t}>{t}</option>)}
          </select>
        </Box>
        <In c={c} k={`${role}.name`} label="Full name" />
        <In c={c} k={`${role}.age`} label="Age" num max={3} />
      </div>
      <div className="vf-rel">
        <Box label="Relation">
          <select className="ra-select" value={p.relation} onChange={(e) => c.set(`${role}.relation`, e.target.value)}>
            {RELATIONS.map((t) => <option key={t}>{t}</option>)}
          </select>
        </Box>
        <In c={c} k={`${role}.parent`} label="Father / mother / spouse" />
      </div>
      <In c={c} k={`${role}.address`} label={address} area />
      {children}
      <Two>
        <In c={c} k={`${role}.mobile`} label="Mobile" optional={role === "owner"} type="tel" />
        <In c={c} k={`${role}.email`} label="Email" optional type="email" />
      </Two>
    </Card>
  );
}

const Card = ({ title, note, children }) => (
  <section className="ra-card vf-card"><h2>{title}{note && <small>{note}</small>}</h2>{children}</section>
);
const Two = ({ children }) => <div className="ra-grid2">{children}</div>;

function Box({ label, optional, error, children }) {
  return (
    <div className={`ra-field${error ? " vf-bad" : ""}`}>
      <span>{label}{optional && <em> (optional)</em>}</span>{children}
      {error && <small className="vf-msg">{error}</small>}
    </div>
  );
}

/** One box. num: digits only. */
function In({ c, k, label, optional, num, max, mode, type, area, placeholder }) {
  const Tag = area ? "textarea" : "input";
  const inputMode = mode || (num ? "numeric" : type === "tel" ? "tel" : undefined);
  return (
    <Box label={label} optional={optional} error={c.errs[k]}>
      <Tag className="ra-input" aria-label={label} name={`ag-${k}`} value={at(c.f, k) ?? ""} maxLength={max || (area ? 300 : type === "url" ? 2000 : 160)}
        placeholder={placeholder} inputMode={inputMode} autoComplete="off" {...(area ? { rows: 2 } : { type: type || "text" })}
        onChange={(e) => c.set(k, num ? digits(e.target.value) : e.target.value)} />
    </Box>
  );
}
