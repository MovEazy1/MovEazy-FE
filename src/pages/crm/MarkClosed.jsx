/**
 * Closing a client, the same way wherever they show in the CRM (moved_in.sql).
 *
 *   ClosePrompt           the details: Closed by us (flat, rent, total brokerage and how
 *                         it splits with the flat's brokers, credit date; ₹1,000 referral discount when a past client sent them)
 *                         or Closed outside (why)
 *   SendFeedbackPrompt    straight after closing: WhatsApp them their moved-in page
 *                         (feedback, rent agreement, flat, refer a friend)
 *   MarkClosedSheet       both, in a side sheet: Follow-ups, Pipeline, phone CRM and
 *                         every other list with FollowUpActions
 *   FeedbackLinkButton    the same WhatsApp, any time, from the client record
 */
import { useEffect, useState } from "react";
import { CheckCircle2, MessageCircle } from "lucide-react";
import { supabase } from "../../lib/supabase";
import { CLOSED_STATUSES, setClientStatus } from "../../lib/crmClients";
import { DEFAULT_CLOSED_OUTSIDE_REASONS } from "../../lib/crmSettings";
import { REFERRAL_AMOUNT, feedbackWhatsApp, fetchFeedbackLink } from "../../lib/movedIn";
import { fetchFlatChain, findFlatId } from "../../lib/brokerChain";
import { chainProblems } from "../../lib/brokerSplit";
import { CALLING_EXEC } from "../../lib/adminScopes";
import { BrokerChainEditor } from "./BrokerChain";
import { useCrm } from "./CrmShell";
import { Btn, C, Chip } from "./crmUi";
import { SideSheet } from "./FollowUpControls";
import { goContact } from "../../lib/numberLock";

const inrPlain = (n) => `₹${Number(n).toLocaleString("en-IN")}`;

export function ClosePrompt({ status, reasons, referred = false, onCancel, onConfirm, busy = false }) {
  const outside = status === "closed_outside";
  const [reason, setReason] = useState(outside ? reasons[0] ?? "Other" : "");
  const [propertyId, setPropertyId] = useState("");
  const [rent, setRent] = useState("");
  const [brokerage, setBrokerage] = useState("");
  const [creditDate, setCreditDate] = useState("");

  // A calling executive never sees a broker: the database splits their deals by the flat's own chain.
  const crm = useCrm();
  const exec = crm?.access?.role === CALLING_EXEC;
  /** The flat's brokers, copied onto this deal: null until a flat's have loaded (then its own are used). */
  const [chain, setChain] = useState(null);
  const [chainNote, setChainNote] = useState("");
  const typeFlat = (v) => { setPropertyId(v); setChain(null); setChainNote(""); };
  const typed = propertyId.trim();
  useEffect(() => {
    if (outside || exec || typed.length < 6) return undefined;
    let alive = true;
    const t = setTimeout(async () => {
      let next = null;
      let note;
      try {
        const id = await findFlatId(typed);
        if (id) next = await fetchFlatChain(id);
        note = !id ? "No flat with this code yet." : next.length ? "From the flat. Changes here are for this deal only." : "No brokers saved on this flat.";
      } catch {
        note = "Couldn't load the flat's brokers. They are still used for the split.";
      }
      if (alive) { setChain(next); setChainNote(note); }
    }, 300);
    return () => { alive = false; clearTimeout(t); };
  }, [typed, outside, exec]);
  const problems = chain ? chainProblems(chain) : [];

  return (
    <div className="crm-card" style={{ borderColor: outside ? C.textMute : C.accent, display: "flex", flexDirection: "column", gap: 10 }}>
      <span className="crm-label" style={{ color: outside ? C.textMute : C.accent }}>
        {outside ? "Closed outside — why?" : "Closed by us — the details"}
      </span>

      {outside ? (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
          {reasons.map((r) => (
            <Chip key={r} on={reason === r} onClick={() => setReason(r)}>{r}</Chip>
          ))}
        </div>
      ) : (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <span className="crm-label" title="The flat code (or old MZ- ID) shows the building and owner contact on their moved-in page">Flat code</span>
              <input className="crm-input" value={propertyId} placeholder="BLR-HSR-00142"
                onChange={(e) => typeFlat(e.target.value.toUpperCase())} />
            </label>
            <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <span className="crm-label">Rent agreed</span>
              <input className="crm-input crm-num" type="number" value={rent} placeholder="44000"
                onChange={(e) => setRent(e.target.value)} />
            </label>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <span className="crm-label">Total brokerage</span>
              <input className="crm-input crm-num" type="number" min="0" value={brokerage} placeholder="40000"
                onChange={(e) => setBrokerage(e.target.value)} />
            </label>
            <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <span className="crm-label">Expected credit date</span>
              <input className="crm-input" type="date" value={creditDate}
                onChange={(e) => setCreditDate(e.target.value)} />
            </label>
          </div>
          {!exec && (
            <div style={{ display: "grid", gap: 6 }}>
              <span className="crm-label">Who earns what</span>
              {chainNote && <span className="crm-mute" style={{ fontSize: 11 }}>{chainNote}</span>}
              {chain
                ? <BrokerChainEditor chain={chain} onChange={setChain} total={brokerage} actorEmail={crm?.access?.email ?? ""} />
                : !chainNote && <span className="crm-mute" style={{ fontSize: 11.5 }}>Enter the flat code to see its brokers. Without one, all of it is MovEazy&rsquo;s.</span>}
            </div>
          )}
          {referred && (
            <p style={{ margin: 0, fontSize: 12, lineHeight: 1.5, color: C.accent, fontWeight: 600 }}>
              Referred by a past client: take {inrPlain(REFERRAL_AMOUNT)} off their brokerage (enter the amount after the discount).
              The referrer's {inrPlain(REFERRAL_AMOUNT)} goes on Feedback → Referral payouts.
            </p>
          )}
        </>
      )}

      <div style={{ display: "flex", gap: 7 }}>
        <Btn variant="primary" disabled={busy || problems.length > 0}
          title={problems.length ? `Still needed: ${problems.join(", ")}` : undefined}
          onClick={() => onConfirm({
            reason, propertyId,
            rent: rent === "" ? null : Number(rent),
            total: brokerage === "" ? null : Number(brokerage),
            shares: chain,
            creditDate,
          })}>
          {busy ? "Saving…" : "Confirm"}
        </Btn>
        <Btn onClick={onCancel}>Cancel</Btn>
      </div>
      {problems.length > 0 && <span style={{ fontSize: 11.5, color: C.coral }}>Still needed: {problems.join(", ")}</span>}
      <p className="crm-mute" style={{ fontSize: 11, margin: 0, lineHeight: 1.5 }}>
        This marks their profile as no longer searching, so the site stops sending them matches.
        {outside ? "" : " The deal then appears on the payments list awaiting the money."}
      </p>
    </div>
  );
}

/** Opens WhatsApp with their moved-in link (made on first ask). */
export function useFeedbackLink(client, onToast) {
  const [busy, setBusy] = useState(false);
  const send = async () => {
    // Opened synchronously so the popup isn't blocked; pointed at wa.me once the link is back.
    const win = typeof window !== "undefined" ? window.open("", "_blank") : null;
    setBusy(true);
    try {
      const link = await fetchFeedbackLink(client.id);
      const url = feedbackWhatsApp({ ...link, phone: link.phone || client.phone }, { outside: client.status === "closed_outside" });
      goContact(url, win);
    } catch (e) {
      win?.close();
      onToast?.(e?.message || "Could not make the link", "error");
    } finally {
      setBusy(false);
    }
  };
  const copy = async () => {
    try {
      const link = await fetchFeedbackLink(client.id);
      await navigator.clipboard.writeText(`https://moveazy.co.in/moved-in/${link.token}`);
      onToast?.("Moved-in link copied");
    } catch (e) {
      onToast?.(e?.message || "Could not copy the link", "error");
    }
  };
  return { send, copy, busy };
}

export function SendFeedbackPrompt({ client, onDone, onToast }) {
  const { send, copy, busy } = useFeedbackLink(client, onToast);
  return (
    <div className="crm-card" style={{ borderColor: C.accent, display: "flex", flexDirection: "column", gap: 10 }}>
      <span className="crm-label" style={{ color: C.accent, display: "flex", alignItems: "center", gap: 6 }}>
        <CheckCircle2 size={14} /> {client.status === "closed_outside" ? "Closed outside" : "Closed by us"} — send their feedback link
      </span>
      <p style={{ margin: 0, fontSize: 12.5, lineHeight: 1.5, color: C.textDim }}>
        Their moved-in page: rate us, rent agreement{client.status === "closed_outside" ? "" : ", their flat"}, and refer a friend ({inrPlain(REFERRAL_AMOUNT)} each way).
        WhatsApp opens with the message ready — just tap send.
      </p>
      <div style={{ display: "flex", gap: 7, flexWrap: "wrap" }}>
        <Btn variant="primary" disabled={busy} onClick={async () => { await send(); onDone?.(); }}>
          <MessageCircle size={14} /> Send on WhatsApp
        </Btn>
        <Btn onClick={copy}>Copy link</Btn>
        <Btn onClick={onDone}>Later</Btn>
      </div>
    </div>
  );
}

export function FeedbackLinkButton({ client, onToast, sm = true }) {
  const { send, busy } = useFeedbackLink(client, onToast);
  if (!CLOSED_STATUSES.includes(client.status)) return null;
  return (
    <Btn sm={sm} disabled={busy} onClick={send} title="WhatsApp them their moved-in page: feedback, rent agreement, refer a friend">
      <MessageCircle size={13} /> Feedback link
    </Btn>
  );
}

/** Full client row, for setClientStatus's side effects (DNP count, payment status, profile). */
async function fetchClientRow(id) {
  const { data, error } = await supabase.from("crm_clients").select("*").eq("id", id).maybeSingle();
  if (error) throw error;
  return data;
}

export function MarkClosedSheet({ client: given, initialStatus = "", onClose, onDone, onToast }) {
  const crm = useCrm();
  const [client, setClient] = useState(given?.status ? given : null);
  const [status, setStatus] = useState(initialStatus);
  const [closed, setClosed] = useState(null);
  const [busy, setBusy] = useState(false);
  const reasons = crm?.settings?.closedOutsideReasons?.length ? crm.settings.closedOutsideReasons : DEFAULT_CLOSED_OUTSIDE_REASONS;

  useEffect(() => {
    let alive = true;
    fetchClientRow(given.id).then((row) => { if (alive && row) setClient(row); }).catch(() => {});
    return () => { alive = false; };
  }, [given.id]);

  const confirm = async (extra) => {
    if (!client) return;
    setBusy(true);
    try {
      const row = await setClientStatus(client, status, { actorEmail: crm?.access?.email ?? "", ...extra });
      crm?.patchClient?.(row);
      crm?.setData?.((d) => (d.touches
        ? { ...d, touches: [{ client_id: row.id, actor_email: crm?.access?.email ?? "", type: "status", created_at: new Date().toISOString() }, ...d.touches] }
        : d));
      if (row.split_error) onToast?.(row.split_error, "error");
      setClosed(row);
      onDone?.(row);
    } catch (e) {
      onToast?.(e?.message || "Could not close the client", "error");
    } finally {
      setBusy(false);
    }
  };

  const name = given.name || client?.name || "client";
  return (
    <SideSheet title={`Mark closed · ${name}`} onClose={onClose}>
      {closed ? (
        <SendFeedbackPrompt client={closed} onDone={onClose} onToast={onToast} />
      ) : !status ? (
        <div style={{ display: "grid", gap: 10 }}>
          <span className="crm-label">How did it close?</span>
          <Btn variant="primary" onClick={() => setStatus("closed_by_us")}>Closed by us — moved into a MovEazy flat</Btn>
          <Btn onClick={() => setStatus("closed_outside")}>Closed outside — found a home elsewhere</Btn>
        </div>
      ) : !client ? (
        <p className="crm-mute">Loading…</p>
      ) : (
        <ClosePrompt status={status} reasons={reasons} referred={!!client.referred_by} busy={busy}
          onCancel={() => (initialStatus ? onClose() : setStatus(""))} onConfirm={confirm} />
      )}
    </SideSheet>
  );
}
