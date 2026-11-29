/**
 * On the client record (moved_in.sql): their feedback once they've given it
 * (reopen lets them answer again), who referred them (set or change by hand —
 * a friend who just called), the friends they referred, and the moved-in link.
 */
import { useEffect, useMemo, useState } from "react";
import { Gift, Star } from "lucide-react";
import { supabase } from "../../lib/supabase";
import { REFERRAL_AMOUNT, lostLabel, recommendLabel, reopenFeedback, setReferredBy } from "../../lib/movedIn";
import { CLOSED_STATUSES, statusLabel } from "../../lib/crmClients";
import { useCrm } from "./CrmShell";
import { Btn, C } from "./crmUi";

const digits = (s) => String(s || "").replace(/\D/g, "");

function ReferrerPicker({ client, clients, onPick, onCancel }) {
  const [q, setQ] = useState("");
  const hits = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (t.length < 2) return [];
    const d = digits(t);
    return clients
      .filter((c) => c.id !== client.id && ((c.name || "").toLowerCase().includes(t) || (d.length >= 4 && digits(c.phone).includes(d))))
      .slice(0, 8);
  }, [q, clients, client.id]);
  return (
    <div style={{ display: "grid", gap: 6 }}>
      <input className="crm-input" autoFocus value={q} placeholder="Referrer's name or phone" onChange={(e) => setQ(e.target.value)} />
      {hits.map((c) => (
        <button key={c.id} type="button" className="crm-card" onClick={() => onPick(c)}
          style={{ textAlign: "left", cursor: "pointer", padding: "7px 10px", font: "inherit", fontSize: 12.5 }}>
          <b>{c.name || "—"}</b> <span className="crm-mute">{c.phone} · {statusLabel(c.status)}</span>
        </button>
      ))}
      <div><Btn sm onClick={onCancel}>Cancel</Btn></div>
    </div>
  );
}

export default function ClientReferral({ client, canWrite, onPatch, onToast, onChanged, linkButton = null }) {
  const crm = useCrm();
  const clients = useMemo(() => crm?.allClients ?? crm?.clients ?? [], [crm?.allClients, crm?.clients]);
  const [fb, setFb] = useState(null);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const closed = CLOSED_STATUSES.includes(client.status);

  useEffect(() => {
    let alive = true;
    setFb(null);
    if (!closed) return undefined;
    supabase.from("client_feedback").select("*").eq("client_id", client.id).maybeSingle()
      .then(({ data }) => { if (alive) setFb(data || null); });
    return () => { alive = false; };
  }, [client.id, closed]);

  const referrer = client.referred_by ? clients.find((c) => c.id === client.referred_by) : null;
  const friends = clients.filter((c) => c.referred_by === client.id);

  const pick = async (ref) => {
    setBusy(true);
    try {
      await setReferredBy(client.id, ref?.id ?? null);
      onPatch?.({ ...client, referred_by: ref?.id ?? null });
      setPicking(false);
      onChanged?.();
      onToast?.(ref ? `Referred by ${ref.name || "them"}` : "Referral removed");
    } catch (e) {
      onToast?.(e?.message || "Could not save", "error");
    } finally {
      setBusy(false);
    }
  };
  const reopen = async () => {
    try {
      await reopenFeedback(client.id);
      setFb((f) => (f ? { ...f, locked: false } : f));
      onChanged?.();
      onToast?.("Reopened — their link takes a new answer");
    } catch (e) {
      onToast?.(e?.message || "Could not reopen", "error");
    }
  };

  if (!closed && !client.referred_by && !friends.length && !canWrite) return null;

  return (
    <div style={{ display: "grid", gap: 8, marginTop: 4 }}>
      {fb && (
        <div className="crm-card" style={{ display: "grid", gap: 4, fontSize: 12.5 }}>
          <span className="crm-label" style={{ display: "flex", alignItems: "center", gap: 5 }}><Star size={12} /> Their feedback</span>
          <span>Speed <b>{fb.speed}/5</b> · Coordination <b>{fb.coordination}/5</b> · Understanding <b>{fb.understanding}/5</b>
            {fb.partner_rating ? <> · Partner <b>{fb.partner_rating}/5</b></> : null}</span>
          <span>Would recommend <b>{recommendLabel(fb.recommend)}</b>
            {fb.lost_reason ? <> · Why not us: <b>{fb.lost_reason === "other" ? fb.lost_other || "Other" : lostLabel(fb.lost_reason)}</b></> : null}</span>
          {fb.comment && <span className="crm-mute">“{fb.comment}”</span>}
          {canWrite && fb.locked && <div><Btn sm onClick={reopen}>Reopen feedback</Btn></div>}
          {!fb.locked && <span className="crm-mute">Reopened — waiting for a new answer</span>}
        </div>
      )}

      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: 12.5 }}>
        {linkButton}
        {client.referred_by ? (
          <span style={{ display: "inline-flex", alignItems: "center", gap: 5, color: C.accent, fontWeight: 600 }}>
            <Gift size={13} /> Referred by {referrer?.name || "a past client"}
            {client.referral_discount ? ` · ₹${Number(client.referral_discount).toLocaleString("en-IN")} off brokerage` : ` · ₹${REFERRAL_AMOUNT.toLocaleString("en-IN")} off on closing`}
          </span>
        ) : null}
        {canWrite && !picking && (
          <Btn sm disabled={busy} onClick={() => setPicking(true)}>{client.referred_by ? "Change referrer" : "Set referred by"}</Btn>
        )}
        {canWrite && client.referred_by && !picking && <Btn sm disabled={busy} onClick={() => pick(null)}>Remove</Btn>}
        {friends.length > 0 && (
          <span className="crm-mute">
            Referred {friends.length}: {friends.map((f) => `${f.name || "—"}${f.status === "closed_by_us" ? " ✓" : ""}`).join(", ")}
          </span>
        )}
      </div>
      {picking && <ReferrerPicker client={client} clients={clients} onPick={pick} onCancel={() => setPicking(false)} />}
    </div>
  );
}
