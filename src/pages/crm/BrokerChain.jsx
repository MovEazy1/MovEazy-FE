/**
 * A flat's brokers, from us to the owner.
 *
 *   BrokerChainEditor   pick or add up to four, in order, with each one's part of
 *                       the brokerage: the property form, closing a deal, Payments
 *   BrokerChainButton   "Ravi +2" on a flat; opens everyone in order with call and
 *                       WhatsApp
 */
import { useEffect, useState } from "react";
import { MessageCircle, Phone } from "lucide-react";
import { Btn, C, inr } from "./crmUi";
import { SideSheet } from "./FollowUpControls";
import { whatsappUrl } from "../../lib/crmSettings";
import { fetchBrokers, pocMessage, setBrokerPhone, upsertBroker } from "../../lib/crmPropertyInternal";
import { formatForDisplay, normalizeIndianMobile } from "../../lib/mobile";
import {
  MAX_BROKERS, chainLabel, chainRole, defaultShares, isDefaultSplit, moveazyPct, splitAmounts, withDefaultShares,
} from "../../lib/brokerSplit";

const slot = (b) => ({ broker_id: b.id, name: b.name || "", phone: b.phone || "", agency: b.agency || "" });

function NewBroker({ initial, actorEmail, taken, onSaved, onCancel }) {
  const [f, setF] = useState({ name: "", phone: "", agency: "", ...initial });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!f.name.trim()) return setErr("A broker needs a name.");
    if (!normalizeIndianMobile(f.phone)) return setErr("Enter their 10-digit mobile number.");
    setBusy(true);
    setErr("");
    try {
      const row = await upsertBroker(f, actorEmail);
      if (!row?.id) throw new Error("Could not save this broker.");
      if (taken.includes(row.id)) return setErr(`${row.name} (same number) is already on this flat.`);
      onSaved(row);
    } catch (e) {
      setErr(e?.message || "Could not save this broker.");
    } finally {
      setBusy(false);
    }
    return undefined;
  };
  return (
    <div style={{ display: "grid", gap: 6, padding: 10, border: `1px solid ${C.lineSoft}`, borderRadius: 8, background: C.surface }}>
      <input className="crm-input" placeholder="Broker name *" aria-label="Broker name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
      <input className="crm-input" placeholder="Mobile *" aria-label="Broker mobile" inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
      <input className="crm-input" placeholder="Agency (optional)" aria-label="Broker agency" value={f.agency} onChange={(e) => setF({ ...f, agency: e.target.value })} />
      {err && <span role="alert" style={{ fontSize: 11.5, color: C.coral }}>{err}</span>}
      <div style={{ display: "flex", gap: 6 }}>
        <Btn sm variant="primary" disabled={busy} onClick={save}>{busy ? "Saving…" : "Save broker"}</Btn>
        <Btn sm onClick={onCancel}>Cancel</Btn>
      </div>
      <span className="crm-mute" style={{ fontSize: 10.5 }}>A broker with this number already saved is reused, not duplicated.</span>
    </div>
  );
}

/** A saved broker with no number: ask for it here, and keep it on the broker. */
function AddPhone({ broker, onSaved }) {
  const [phone, setPhone] = useState("");
  const [err, setErr] = useState("");
  const save = async () => {
    if (!normalizeIndianMobile(phone)) return setErr("Enter a 10-digit mobile number.");
    try {
      onSaved(await setBrokerPhone(broker.broker_id, phone));
    } catch (e) {
      setErr(e?.message || "Could not save the number.");
    }
    return undefined;
  };
  return (
    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
      <input className="crm-input" style={{ flex: 1, minWidth: 140, borderColor: C.gold }} inputMode="tel"
        placeholder={`${broker.name}'s mobile *`} aria-label={`${broker.name}'s mobile`} value={phone} onChange={(e) => setPhone(e.target.value)} />
      <Btn sm onClick={save}>Save number</Btn>
      {err && <span role="alert" style={{ fontSize: 11.5, color: C.coral, flexBasis: "100%" }}>{err}</span>}
    </div>
  );
}

/**
 * `chain` / `onChange`: the list in lib/brokerSplit.js. `required`: Broker 1 is
 * always shown. `total`: show rupees beside each percentage. `prefill`: name and
 * number to start a new Broker 1 with. Adding or removing a broker goes back to
 * the usual split for that many.
 */
export function BrokerChainEditor({ chain, onChange, required = false, total, prefill, actorEmail = "", disabled = false }) {
  const [brokers, setBrokers] = useState(null);
  const [adding, setAdding] = useState(-1);
  const list = chain.length || !required ? chain : [{ broker_id: "", pct: defaultShares(1)[0] }];

  useEffect(() => {
    let alive = true;
    fetchBrokers().then((rows) => { if (alive) setBrokers(rows); });
    return () => { alive = false; };
  }, []);

  const put = (i, patch) => onChange(list.map((b, j) => (j === i ? { ...b, ...patch } : b)));
  const pick = (i, row) => {
    setBrokers((cur) => ((cur ?? []).some((b) => b.id === row.id) ? cur.map((b) => (b.id === row.id ? { ...b, ...row } : b)) : [row, ...(cur ?? [])]));
    put(i, slot(row));
    setAdding(-1);
  };
  // Percentages belong to the place in the chain, not the person.
  const up = (i) => onChange(list.map((b, j) => ({ ...(j === i ? list[i - 1] : j === i - 1 ? list[i] : b), pct: b.pct })));
  const taken = (i) => list.filter((_, j) => j !== i).map((b) => b.broker_id).filter(Boolean);
  const amounts = splitAmounts(total, list);
  const ours = moveazyPct(list);

  return (
    <div style={{ display: "grid", gap: 10 }}>
      {list.map((b, i) => {
        const used = taken(i);
        const options = (brokers ?? []).filter((x) => !used.includes(x.id));
        return (
          <div key={b.broker_id || `slot-${i}`} style={{ display: "grid", gap: 6, paddingLeft: 10, borderLeft: `2px solid ${b.broker_id ? C.accent : C.gold}` }}>
            <div style={{ display: "flex", gap: 6, alignItems: "baseline", justifyContent: "space-between" }}>
              <span style={{ fontSize: 12.5, fontWeight: 700 }}>
                Broker {i + 1}{required && i === 0 ? " *" : ""}
                <span className="crm-mute" style={{ fontWeight: 400, fontSize: 11 }}> · {chainRole(i, list.length)}</span>
              </span>
              {!disabled && (
                <span style={{ display: "flex", gap: 4, flex: "none" }}>
                  {i > 0 && <Btn sm aria-label={`Move Broker ${i + 1} up`} title="Closer to us" onClick={() => up(i)}>↑</Btn>}
                  {(i > 0 || !required || list.length > 1) && (
                    <Btn sm aria-label={`Remove Broker ${i + 1}`} onClick={() => { setAdding(-1); onChange(withDefaultShares(list.filter((_, j) => j !== i))); }}>Remove</Btn>
                  )}
                </span>
              )}
            </div>
            {adding === i ? (
              <NewBroker initial={i === 0 && !b.broker_id ? prefill : undefined} actorEmail={actorEmail} taken={used}
                onSaved={(row) => pick(i, row)} onCancel={() => setAdding(-1)} />
            ) : (
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                <select className="crm-input" style={{ flex: 1, minWidth: 170 }} aria-label={`Broker ${i + 1}`} disabled={disabled}
                  value={b.broker_id || ""} onChange={(e) => { const row = options.find((x) => x.id === e.target.value); if (row) pick(i, row); }}>
                  <option value="">{brokers === null ? "Loading brokers…" : "Pick a broker…"}</option>
                  {b.broker_id && !options.some((x) => x.id === b.broker_id) && <option value={b.broker_id}>{b.name || "Saved broker"}</option>}
                  {options.map((x) => (
                    <option key={x.id} value={x.id}>{[x.name, x.agency, formatForDisplay(normalizeIndianMobile(x.phone))].filter(Boolean).join(" · ")}</option>
                  ))}
                </select>
                {!disabled && <Btn sm onClick={() => setAdding(i)}>+ New</Btn>}
              </div>
            )}
            {b.broker_id && adding !== i && !normalizeIndianMobile(b.phone) && <AddPhone broker={b} onSaved={(row) => pick(i, row)} />}
            <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 12 }}>
              Earns
              <input className="crm-input crm-num" type="number" min="0" max="100" style={{ width: 74 }} aria-label={`Broker ${i + 1} share %`}
                disabled={disabled} value={b.pct ?? ""} onChange={(e) => put(i, { pct: e.target.value })} />
              % of the brokerage{amounts.brokers[i] != null ? <b className="crm-num">· ₹{amounts.brokers[i].toLocaleString("en-IN")}</b> : ""}
            </label>
          </div>
        );
      })}

      {!disabled && list.length < MAX_BROKERS && (list.length === 0 || list[list.length - 1].broker_id) && (
        <div><Btn sm onClick={() => onChange(withDefaultShares([...list, { broker_id: "" }]))}>+ Add Broker {list.length + 1}</Btn></div>
      )}

      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", fontSize: 12.5, fontWeight: 700, color: ours < 0 ? C.coral : C.accent }}>
        <span>{ours < 0 ? `The shares are ${-ours}% over 100%` : `MovEazy earns ${ours}%`}{ours >= 0 && amounts.moveazy != null ? ` · ₹${amounts.moveazy.toLocaleString("en-IN")}` : ""}</span>
        {!disabled && !isDefaultSplit(list) && <Btn sm onClick={() => onChange(withDefaultShares(list))}>Usual split</Btn>}
      </div>
    </div>
  );
}

/** Us → Broker 1 → … → the owner, each a tap away. */
export function BrokerChainButton({ chain, listing, style }) {
  const [open, setOpen] = useState(false);
  if (!chain?.length) return null;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} title="Everyone between us and the owner"
        style={{ background: "none", border: 0, padding: 0, font: "inherit", fontSize: 11.5, fontWeight: 600, color: C.accent, cursor: "pointer", textAlign: "left", display: "block", ...style }}>
        Broker: {chainLabel(chain)}
      </button>
      {open && (
        <SideSheet title={`Brokers · ${listing.code || listing.property_id}`} onClose={() => setOpen(false)}>
          <span className="crm-mute" style={{ fontSize: 12 }}>{[listing.flat_type, listing.area, inr(listing.rent)].filter(Boolean).join(" · ")}</span>
          <span style={{ fontSize: 12.5, fontWeight: 700 }}>MovEazy <span className="crm-mute" style={{ fontWeight: 400 }}>· {moveazyPct(chain)}% of the brokerage</span></span>
          {chain.map((b, i) => {
            const phone = normalizeIndianMobile(b.phone);
            const wa = whatsappUrl(b.phone, pocMessage({ pocName: b.name, propertyId: listing.property_id, title: listing.title, area: listing.area }));
            return (
              <div key={b.broker_id} className="crm-card" style={{ display: "grid", gap: 6 }}>
                <span className="crm-label">↓ Broker {i + 1} · {chainRole(i, chain.length)}</span>
                <b style={{ fontSize: 14 }}>{b.name}{b.agency ? ` · ${b.agency}` : ""}</b>
                <span className="crm-mute crm-num" style={{ fontSize: 12 }}>{phone ? formatForDisplay(phone) : "No number"} · {b.pct}% of the brokerage</span>
                {phone && (
                  <div style={{ display: "flex", gap: 6 }}>
                    <a className="crm-btn crm-btn--sm" style={{ textDecoration: "none" }} href={`tel:+91${phone}`}><Phone size={12} /> Call</a>
                    {wa && <a className="crm-btn crm-btn--sm crm-btn--wa" style={{ textDecoration: "none" }} href={wa} target="_blank" rel="noopener noreferrer"><MessageCircle size={12} /> WhatsApp</a>}
                  </div>
                )}
              </div>
            );
          })}
          <span style={{ fontSize: 12.5, fontWeight: 700 }}>↓ Owner</span>
        </SideSheet>
      )}
    </>
  );
}
