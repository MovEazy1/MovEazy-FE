/**
 * Broker leads: the Broker badge (wherever a lead is listed) and, in the lead
 * record, Mark as broker / Undo (lib/crmBrokerMark.js, crm_mark_broker.sql).
 *
 * The broker numbers are loaded once by the shell (crm.brokerPhones); a page
 * outside the shell (or before they arrive) simply shows no badge.
 */
import { useMemo, useState } from "react";
import { useCrm } from "./CrmShell";
import { Btn, C } from "./crmUi";
import CitySelect from "../../components/city/CitySelect";
import { SCOPES } from "../../lib/adminScopes";
import { whatsappUrl } from "../../lib/crmSettings";
import {
  brokerIndex, brokerLine, brokerOf, brokerState, fetchBrokerPhones, markBroker, partnerInviteMessage,
  unmarkBroker, unmarkMessage,
} from "../../lib/crmBrokerMark";

/** Map(mobile → broker row), from the shell's data. */
export function useBrokerIndex() {
  const crm = useCrm();
  const rows = crm?.brokerPhones;
  return useMemo(() => brokerIndex(rows), [rows]);
}

/** The small "Broker" tag. Renders nothing for a number that isn't a broker. */
export function BrokerTag({ phone, index: given, style }) {
  const own = useBrokerIndex();
  const row = brokerOf(given ?? own, phone);
  if (!row) return null;
  return (
    <span title={brokerLine(row)} className="crm-broker-tag" style={{
      flex: "none", fontSize: 9.5, fontWeight: 800, letterSpacing: 0.3, textTransform: "uppercase",
      color: C.gold, border: `1px solid ${C.gold}`, borderRadius: 4, padding: "0 4px", lineHeight: "14px", ...style,
    }}>
      Broker
    </span>
  );
}

/** In the lead record: where this number stands, and Mark / Undo. */
export function BrokerMarkPanel({ client, access, onToast, onChanged }) {
  const crm = useCrm();
  const index = useBrokerIndex();
  const row = brokerOf(index, client.phone);
  const state = brokerState(row);
  const canWrite = access?.has?.(SCOPES.CLIENTS_WRITE);
  const [open, setOpen] = useState(false);
  const [city, setCity] = useState(client.city || "Bengaluru");
  const [busy, setBusy] = useState(false);
  const [invite, setInvite] = useState(false);

  const refresh = async () => {
    const rows = await fetchBrokerPhones();
    crm?.setData?.((d) => ({ ...d, brokerPhones: rows }));
  };

  const save = async () => {
    setBusy(true);
    try {
      const r = await markBroker(client.id, city);
      await refresh();
      setOpen(false);
      if (r?.state === "partner") {
        onToast?.(r.already ? "Already a MovEazy Partner · nothing changed" : `Marked broker · now a MovEazy Partner in ${city} (no Premium)`);
      } else {
        onToast?.(r?.already ? "Already marked broker" : `Marked broker · joins as a partner in ${city} when they sign in`);
        setInvite(true);
      }
      onChanged?.();
    } catch (e) {
      onToast?.(e?.message || "Couldn't mark them", "error");
    } finally {
      setBusy(false);
    }
  };

  const undo = async () => {
    if (!window.confirm(`Undo the Broker mark on ${client.name || "this lead"}?`)) return;
    setBusy(true);
    try {
      const r = await unmarkBroker(client.id);
      await refresh();
      setInvite(false);
      onToast?.(unmarkMessage(r));
      onChanged?.();
    } catch (e) {
      onToast?.(e?.message || "Couldn't undo it", "error");
    } finally {
      setBusy(false);
    }
  };

  const hasPhone = Boolean(String(client.phone || "").replace(/\D/g, ""));
  if (state === "none" && (!canWrite || !hasPhone)) return null;
  const inviteUrl = whatsappUrl(client.phone, partnerInviteMessage(client.name));

  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: 12.5 }}>
      <span className="crm-label" style={{ margin: 0 }}>Broker</span>
      {state !== "none" && <BrokerTag phone={client.phone} index={index} />}
      {state !== "none" && <span className="crm-mute">{brokerLine(row)}</span>}
      {canWrite && (state === "none" || state === "directory") && !open && (
        <Btn sm onClick={() => { setCity(client.city || "Bengaluru"); setOpen(true); }} disabled={busy || !hasPhone}
          title="Adds this number to MovEazy Partners (no Premium) and the Brokers directory">
          Mark as broker
        </Btn>
      )}
      {canWrite && open && (
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          <span className="crm-mute">Partner city</span>
          <CitySelect className="crm-input" style={{ width: "auto", padding: "3px 8px", fontSize: 12.5 }}
            value={city} onChange={setCity} label="Partner city" disabled={busy} />
          <Btn sm variant="primary" onClick={save} disabled={busy}>{busy ? "Saving…" : "Save"}</Btn>
          <Btn sm onClick={() => setOpen(false)} disabled={busy}>Cancel</Btn>
        </span>
      )}
      {canWrite && row?.marked && (
        <Btn sm onClick={undo} disabled={busy} title="Remove the Broker mark">Undo</Btn>
      )}
      {(invite || state === "waiting") && inviteUrl && (
        <a className="crm-btn crm-btn--wa crm-btn--sm" href={inviteUrl} target="_blank" rel="noreferrer"
          title="Opens WhatsApp with the message ready; nothing is sent until you tap send">
          Send Partners app link
        </a>
      )}
    </div>
  );
}
