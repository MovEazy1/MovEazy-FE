/**
 * Money owed on deals we closed.
 *
 * Two roles meet on this screen. Anyone with CRM access records the brokerage,
 * the date it's expected, and — when it lands — that payment was received. Only
 * the super admin approves, and approval is the end of the line: the row stops
 * moving after that, for everyone.
 *
 * Both transitions call Postgres functions rather than updating the row, so the
 * rule holds even for someone talking to the database directly.
 */
import CodeText from "../../components/CodeText";
import FlatCode from "../../components/FlatCode";
import { flatCode } from "../../lib/flatCodes";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useCrm } from "./CrmShell";
import {
  approvePayment, fetchNotifications, markNotificationRead, markPaymentReceived,
  paymentLabel, saveCreditDate, summarisePayments,
} from "../../lib/crmPayments";
import { fetchDealShares, fetchFlatChain, findFlatId, markSharePaid, saveDealSplit } from "../../lib/brokerChain";
import { chainProblems } from "../../lib/brokerSplit";
import { BrokerChainEditor } from "./BrokerChain";
import { SideSheet } from "./FollowUpControls";
import { isSuperAdminEmail } from "../../lib/adminScopes";
import { SCOPES } from "../../lib/adminScopes";
import { Btn, C, Chip, Empty, Toast, inr, relTime, shortDate } from "./crmUi";

function Stat({ label, value, tone }) {
  return (
    <div style={{ border: `1px solid ${C.line}`, borderRadius: 10, background: C.surface, padding: "12px 14px", minWidth: 150 }}>
      <div className="crm-label">{label}</div>
      <div className="crm-num" style={{ fontSize: 20, fontWeight: 700, marginTop: 3, color: tone || C.text }}>
        {value}
      </div>
    </div>
  );
}

/** A deal's money: the total, our part, the date it is due, and each broker's part. */
function MoneyCell({ client, shares, canEdit, isSuper, onSaved, onToast, onSplit, onPaid, busy }) {
  const [date, setDate] = useState(client.expected_credit_date ?? "");
  // Approved is final for the team; the super admin can still correct the split.
  const locked = client.payment_status === "approved";
  const canSplit = canEdit && (!locked || isSuper);

  useEffect(() => { setDate(client.expected_credit_date ?? ""); }, [client.expected_credit_date]);

  const commit = async () => {
    if ((date || null) === (client.expected_credit_date ?? null)) return;
    try {
      onSaved(await saveCreditDate(client.id, date));
    } catch (e) {
      onToast(e?.message || "Could not save", "error");
    }
  };
  const total = client.brokerage_total;

  return (
    <div style={{ display: "grid", gap: 6 }}>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <span className="crm-num" style={{ fontWeight: 700 }}>
          {inr(client.brokerage_amount)}
          {total != null && <span className="crm-mute" style={{ fontWeight: 400 }}> of {inr(total)}</span>}
        </span>
        {canEdit && !locked ? (
          <input className="crm-input" type="date" value={date} onChange={(e) => setDate(e.target.value)} onBlur={commit}
            style={{ width: 140 }} title="Expected credit date" aria-label="Expected credit date" />
        ) : client.expected_credit_date ? <span className="crm-mute">{shortDate(client.expected_credit_date)}</span> : null}
        {canSplit && <Btn sm onClick={onSplit}>{total != null || shares.length ? "Edit split" : "Set brokerage"}</Btn>}
      </div>
      {shares.map((s) => (
        <div key={s.id} style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", fontSize: 12 }}>
          <span>Broker {s.position} · <b>{s.name}</b> <span className="crm-num">{s.amount == null ? `${s.pct}%` : `${inr(s.amount)} (${s.pct}%)`}</span></span>
          {s.paid_at ? (
            <>
              <span style={{ color: C.accent, fontWeight: 600 }} title={`Marked by ${s.paid_by}`}>✓ Paid {shortDate(s.paid_at)}</span>
              {canEdit && <Btn sm disabled={busy} onClick={() => onPaid(s, false)}>Undo</Btn>}
            </>
          ) : canEdit && s.amount != null && s.amount > 0 ? (
            <Btn sm disabled={busy} onClick={() => onPaid(s, true)}>Mark paid</Btn>
          ) : null}
        </div>
      ))}
    </div>
  );
}

/** One deal's total and who earns what. */
function SplitSheet({ client, shares, actorEmail, onClose, onSaved }) {
  const [total, setTotal] = useState(client.brokerage_total ?? "");
  const [chain, setChain] = useState(shares);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const fresh = client.brokerage_total == null && shares.length === 0;

  // A deal closed before splits existed starts from its flat's brokers.
  useEffect(() => {
    if (!fresh || !client.closed_property_id) return undefined;
    let alive = true;
    findFlatId(client.closed_property_id).then((id) => (id ? fetchFlatChain(id) : []))
      .then((c) => { if (alive) setChain((cur) => (cur.length ? cur : c)); }, () => {});
    return () => { alive = false; };
  }, [fresh, client.closed_property_id]);

  const problems = chainProblems(chain);
  const save = async () => {
    setBusy(true);
    setErr("");
    try {
      onSaved(await saveDealSplit(client.id, total === "" ? null : Number(total), chain));
    } catch (e) {
      setErr(e?.message || "Could not save the split");
      setBusy(false);
    }
  };
  return (
    <SideSheet title={`Brokerage · ${client.name || flatCode(client.closed_property_id) || "deal"}`} onClose={onClose}
      footer={<><Btn onClick={onClose}>Cancel</Btn><Btn variant="primary" disabled={busy || problems.length > 0} onClick={save}>{busy ? "Saving…" : "Save"}</Btn></>}>
      {client.payment_status === "approved" && (
        <p style={{ margin: 0, fontSize: 12, color: C.gold, fontWeight: 600 }}>This payment is approved. Your change is kept in the client&rsquo;s history.</p>
      )}
      {fresh && client.brokerage_amount != null && (
        <p className="crm-mute" style={{ margin: 0, fontSize: 12 }}>Only MovEazy&rsquo;s part, {inr(client.brokerage_amount)}, was recorded on this deal. Enter the total to split it.</p>
      )}
      <label style={{ display: "grid", gap: 4 }}>
        <span className="crm-label">Total brokerage</span>
        <input className="crm-input crm-num" type="number" min="0" value={total} onChange={(e) => setTotal(e.target.value)} placeholder="40000" />
      </label>
      <span className="crm-label">Who earns what</span>
      <BrokerChainEditor chain={chain} onChange={setChain} total={total} actorEmail={actorEmail} />
      {(problems.length > 0 || err) && <span role="alert" style={{ fontSize: 12, color: C.coral }}>{err || `Still needed: ${problems.join(", ")}`}</span>}
    </SideSheet>
  );
}

export default function CrmPaymentsPage() {
  const crm = useCrm();
  const { clients, access } = crm;
  const navigate = useNavigate();

  const [filter, setFilter] = useState("all");
  const [notes, setNotes] = useState([]);
  const [busy, setBusy] = useState("");
  const [toast, setToast] = useState(null);

  const isSuper = isSuperAdminEmail(access.email);
  const canEdit = access.has(SCOPES.CLIENTS_WRITE);
  const showToast = (message, tone = "ok") => {
    setToast({ message, tone });
    setTimeout(() => setToast(null), 2800);
  };

  const loadNotes = useCallback(() => {
    fetchNotifications({ unreadOnly: true, type: "payment" }).then(setNotes);
  }, []);
  useEffect(loadNotes, [loadNotes]);

  /** Each broker's part of each deal. */
  const [shares, setShares] = useState([]);
  const [splitting, setSplitting] = useState(null);
  const loadShares = useCallback(() => fetchDealShares().then(setShares, () => setToast({ message: "Couldn't load the brokers' shares", tone: "error" })), []);
  useEffect(() => { loadShares(); }, [loadShares]);

  const closed = useMemo(
    () => clients.filter((c) => c.status === "closed_by_us"),
    [clients],
  );
  const summary = useMemo(() => summarisePayments(closed), [closed]);
  const sharesOf = useMemo(() => {
    const m = new Map();
    for (const s of shares) m.set(s.client_id, [...(m.get(s.client_id) ?? []), s]);
    return m;
  }, [shares]);
  // What the deals on this page (the chosen city's) still owe their brokers.
  const owed = useMemo(() => {
    const ids = new Set(closed.map((c) => c.id));
    const due = shares.filter((s) => ids.has(s.client_id) && !s.paid_at && s.amount > 0);
    return { total: due.reduce((t, s) => t + s.amount, 0), deals: new Set(due.map((s) => s.client_id)) };
  }, [shares, closed]);

  const rows = useMemo(() => {
    const list = filter === "all" ? closed : filter === "brokers" ? closed.filter((c) => owed.deals.has(c.id)) : closed.filter((c) => c.payment_status === filter);
    return [...list].sort((a, b) => {
      const ad = a.expected_credit_date || "9999";
      const bd = b.expected_credit_date || "9999";
      return ad.localeCompare(bd);
    });
  }, [closed, filter, owed]);

  const act = async (client, fn, okMessage) => {
    setBusy(client.id);
    try {
      await fn();
      await crm.reload();
      loadNotes();
      showToast(okMessage);
    } catch (e) {
      showToast(e?.message || "That didn't work", "error");
    } finally {
      setBusy("");
    }
  };

  const setPaid = async (s, paid) => {
    setBusy(s.client_id);
    try {
      const done = await markSharePaid(s.id, paid);
      setShares((cur) => cur.map((x) => (x.id === s.id ? { ...x, ...done } : x)));
      showToast(paid ? `${s.name} marked paid` : `${s.name} back to unpaid`);
    } catch (e) {
      showToast(e?.message || "That didn't work", "error");
    } finally {
      setBusy("");
    }
  };

  return (
    <div className="crm-scroll" style={{ flex: 1 }}>
      <div style={{ padding: 20, display: "flex", flexDirection: "column", gap: 16, maxWidth: 1100 }}>
        <div>
          <h1 style={{ fontSize: 21, fontWeight: 800, margin: "0 0 6px" }}>Closed by us — payments</h1>
          <p style={{ color: C.textDim, fontSize: 13.5, margin: 0, maxWidth: "66ch", lineHeight: 1.6 }}>
            Every deal we closed, what MovEazy is owed on it, and where that money has got to.
            {isSuper
              ? " You're the only one who can approve, and approval is final."
              : " Marking payment received sends it to the super admin to approve."}
          </p>
        </div>

        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <Stat label="Awaiting" value={inr(summary.awaitedTotal)} />
          <Stat label="Received, unapproved" value={inr(summary.receivedTotal)} tone={C.gold} />
          <Stat label="Approved" value={inr(summary.approvedTotal)} tone={C.accent} />
          <Stat
            label="Overdue"
            value={summary.overdue.length ? `${summary.overdue.length} deal${summary.overdue.length === 1 ? "" : "s"}` : "None"}
            tone={summary.overdue.length ? C.coral : undefined}
          />
          <Stat label="To pay brokers" value={owed.total ? inr(owed.total) : "None"} tone={owed.total ? C.gold : undefined} />
        </div>

        {isSuper && notes.length > 0 && (
          <div className="crm-card" style={{ borderColor: C.gold, background: "#FBF3E4" }}>
            <span className="crm-label" style={{ color: C.gold }}>
              Waiting on you · {notes.length}
            </span>
            <div style={{ display: "flex", flexDirection: "column", gap: 7, marginTop: 8 }}>
              {notes.slice(0, 8).map((n) => (
                <div key={n.id} style={{ display: "flex", gap: 10, alignItems: "baseline", flexWrap: "wrap" }}>
                  <span style={{ fontSize: 12.5, color: C.text }}>{n.title}</span>
                  <span className="crm-mute" style={{ fontSize: 11.5 }}><CodeText text={n.body} /></span>
                  <span className="crm-mute" style={{ fontSize: 11 }}>· {relTime(n.created_at)}</span>
                  <Btn sm onClick={() => markNotificationRead(n.id).then(loadNotes)}>Dismiss</Btn>
                </div>
              ))}
            </div>
          </div>
        )}

        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <Chip on={filter === "all"} onClick={() => setFilter("all")}>All · {closed.length}</Chip>
          <Chip on={filter === "awaited"} onClick={() => setFilter("awaited")}>Awaiting · {summary.awaited.length}</Chip>
          <Chip on={filter === "received"} onClick={() => setFilter("received")}>Received · {summary.received.length}</Chip>
          <Chip on={filter === "approved"} onClick={() => setFilter("approved")}>Approved · {summary.approved.length}</Chip>
          <Chip on={filter === "brokers"} onClick={() => setFilter("brokers")}>Brokers to pay · {owed.deals.size}</Chip>
        </div>

        <div style={{ border: `1px solid ${C.line}`, borderRadius: 10, overflow: "hidden" }}>
          {rows.length === 0 ? (
            <Empty>
              Nothing here yet. A client moves onto this list the moment their status becomes
              “Closed by us”.
            </Empty>
          ) : (
            <div style={{ overflowX: "auto" }}>
              <table className="crm-table">
                <thead>
                  <tr>
                    <th>Client</th><th>Property</th><th>Rent</th>
                    <th>MovEazy&rsquo;s part · expected · brokers</th><th>Status</th><th />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((c) => {
                    const overdue =
                      c.payment_status === "awaited" &&
                      c.expected_credit_date &&
                      new Date(c.expected_credit_date) < new Date();
                    return (
                      <tr key={c.id}>
                        <td>
                          <button type="button" onClick={() => navigate(`/crm/clients?client=${c.id}`)}
                            style={{ color: C.text, fontWeight: 600, textAlign: "left" }}>
                            {c.name || c.email || "Unnamed"}
                          </button>
                        </td>
                        <td className="crm-num" style={{ color: C.accent }}>{c.closed_property_id ? <FlatCode id={c.closed_property_id} /> : "—"}</td>
                        <td className="crm-num">{inr(c.closed_rent)}</td>
                        <td>
                          <MoneyCell client={c} shares={sharesOf.get(c.id) ?? []} canEdit={canEdit} isSuper={isSuper} busy={busy === c.id}
                            onSaved={crm.patchClient} onToast={showToast} onSplit={() => setSplitting(c)} onPaid={setPaid} />
                          {overdue && (
                            <span style={{ color: C.coral, fontSize: 11, marginLeft: 8 }}>overdue</span>
                          )}
                        </td>
                        <td>
                          <span style={{
                            color: c.payment_status === "approved" ? C.accent
                              : c.payment_status === "received" ? C.gold : C.textMute,
                            fontWeight: 600, fontSize: 12,
                          }}>
                            {paymentLabel(c.payment_status)}
                          </span>
                          {c.payment_marked_by && (
                            <div className="crm-mute" style={{ fontSize: 10.5 }}>
                              by {c.payment_marked_by} · {relTime(c.payment_marked_at)}
                            </div>
                          )}
                          {c.payment_approved_by && (
                            <div className="crm-mute" style={{ fontSize: 10.5 }}>
                              approved {relTime(c.payment_approved_at)}
                            </div>
                          )}
                        </td>
                        <td>
                          {c.payment_status === "awaited" && canEdit && (
                            <Btn sm disabled={busy === c.id}
                              onClick={() => act(c, () => markPaymentReceived(c.id), "Sent for approval")}>
                              Payment received
                            </Btn>
                          )}
                          {c.payment_status === "received" && (
                            isSuper ? (
                              <Btn sm variant="primary" disabled={busy === c.id}
                                onClick={() => act(c, () => approvePayment(c.id), "Approved")}>
                                Approve
                              </Btn>
                            ) : (
                              <span className="crm-mute" style={{ fontSize: 11 }}>with the super admin</span>
                            )
                          )}
                          {c.payment_status === "approved" && (
                            <span style={{ color: C.accent, fontSize: 11, fontWeight: 600 }}>✓ settled</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <p className="crm-mute" style={{ fontSize: 11.5, margin: 0, lineHeight: 1.55, maxWidth: "70ch" }}>
          Approval is enforced in the database, not just hidden here — the function behind it refuses
          anyone but the super admin, and nothing moves a deal out of approved. After it, only the
          super admin can change how the brokerage is split.
        </p>
      </div>
      {splitting && (
        <SplitSheet key={splitting.id} client={splitting} shares={sharesOf.get(splitting.id) ?? []} actorEmail={access.email}
          onClose={() => setSplitting(null)}
          onSaved={(money) => {
            crm.patchClient({ id: splitting.id, ...money });
            setSplitting(null);
            loadShares();
            showToast("Brokerage saved");
          }} />
      )}
      <Toast {...(toast ?? {})} />
    </div>
  );
}
