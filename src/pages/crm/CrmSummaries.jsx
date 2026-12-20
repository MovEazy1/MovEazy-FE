/**
 * CRM → Notifications → Summary & alerts: the 9:30 morning summary and, for the
 * super admin, staff warnings; and a client asking for visits or more flats at
 * the end of a list you sent (crm_notifications; each person reads their own).
 */
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Btn, C, Empty, Loading, relTime } from "./crmUi";
import { fetchNotifications, markNotificationRead } from "../../lib/crmPayments";

export const SUMMARY_TYPES = ["follow_up", "inventory_heads", "staff_activity", "staff_warning", "curated"];
const OPENS = { follow_up: ["/crm/follow-ups", "Open Follow-ups"], staff_activity: ["/crm/staff", "Open Staff activity"], staff_warning: ["/crm/staff", "Open Staff activity"] };

/** `onCount`: told how many are unread, for the section chip. */
export default function CrmSummaries({ email, onCount }) {
  const [rows, setRows] = useState(null);
  const load = useCallback(() => fetchNotifications({ type: SUMMARY_TYPES, forEmail: email }).then((r) => { setRows(r); onCount?.(r.filter((n) => !n.read_at).length); }), [email, onCount]);
  useEffect(() => { load(); }, [load]);
  const read = async (list) => { try { await Promise.all(list.map((n) => markNotificationRead(n.id))); } finally { load(); } };

  if (!rows) return <Loading label="Loading…" />;
  const unread = rows.filter((n) => !n.read_at);
  return (
    <div className="crm-scroll" style={{ flex: 1, padding: 12 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
        <span className="crm-mute" style={{ fontSize: 12.5, flex: 1 }}>The morning summary comes here every day at 9:30.</span>
        {unread.length > 1 && <Btn sm onClick={() => read(unread)}>Mark all read</Btn>}
      </div>
      {rows.length === 0 && <Empty>No summary yet. The next one comes at 9:30 in the morning.</Empty>}
      <div style={{ display: "grid", gap: 8, maxWidth: 820 }}>
        {rows.map((n) => {
          const to = n.type === "curated" && n.client_id ? [`/crm/clients?client=${n.client_id}`, "Open client"] : OPENS[n.type];
          return (
            <div key={n.id} className="crm-card" style={{ padding: 12, display: "grid", gap: 6, borderColor: n.type === "staff_warning" && !n.read_at ? C.coral : undefined, opacity: n.read_at ? 0.7 : 1 }}>
              <div style={{ display: "flex", gap: 8, alignItems: "baseline" }}>
                <b style={{ flex: 1, color: n.type === "staff_warning" ? C.coral : C.text, overflowWrap: "anywhere" }}>{n.title}</b>
                <span className="crm-mute" style={{ fontSize: 11, flex: "none" }}>{relTime(n.created_at)}</span>
              </div>
              <div style={{ fontSize: 13, whiteSpace: "pre-wrap", overflowWrap: "anywhere", lineHeight: 1.6 }}>{n.body}</div>
              <div style={{ display: "flex", gap: 6 }}>
                {to && <Link to={to[0]} className="crm-btn crm-btn--sm" style={{ textDecoration: "none" }}>{to[1]}</Link>}
                {!n.read_at && <Btn sm onClick={() => read([n])}>Mark read</Btn>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
