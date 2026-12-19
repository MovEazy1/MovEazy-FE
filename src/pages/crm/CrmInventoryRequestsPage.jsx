/**
 * CRM → Inventory requests: flats asked of partners (city_inventory_head.sql),
 * and what each partner answered — added a flat (with it), has none, or not yet.
 * Anyone with partners.manage sends and sees them (City Inventory Heads and
 * CRM managers). A request is open for 7 days, or until closed here.
 */
import FlatCode from "../../components/FlatCode";
import { flatCode } from "../../lib/flatCodes";
import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { MessageCircle, Plus, RefreshCw } from "lucide-react";
import { useCrm } from "./CrmShell";
import { Btn, C, Chip, Empty, Loading, Toast, relTime, shortDate } from "./crmUi";
import { waLink } from "../../lib/partners";
import { closeInventoryRequest, fetchInventoryRequests, markRequestWhatsApp, requestWhatsAppText } from "../../lib/inventoryHeads";

const RequestInventorySheet = lazy(() => import("./RequestInventorySheet"));
const ALL = "all";

const FILTERS = [
  ["open", "Open"], ["answered", "Has a flat"], ["waiting", "No answer yet"], ["closed", "Closed / expired"], [ALL, "All"],
];

export default function CrmInventoryRequestsPage() {
  const { city, cityState } = useCrm();
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState("");
  const [filter, setFilter] = useState("open");
  const [composing, setComposing] = useState(false);
  const [toast, setToast] = useState("");
  const say = (m) => { setToast(m); setTimeout(() => setToast(""), 2600); };

  const load = useCallback(() => {
    setErr("");
    fetchInventoryRequests(city === ALL ? null : city).then(setRows, (e) => { setRows([]); setErr(e.message); });
  }, [city]);
  useEffect(() => { load(); }, [load]);

  const shown = useMemo(() => (rows ?? []).filter((r) => {
    const added = r.partners.some((p) => p.response === "added");
    if (filter === "open") return r.status === "open";
    if (filter === "answered") return added;
    if (filter === "waiting") return r.status === "open" && r.partners.every((p) => !p.response);
    if (filter === "closed") return r.status !== "open";
    return true;
  }), [rows, filter]);

  const counts = useMemo(() => {
    const all = rows ?? [];
    return {
      open: all.filter((r) => r.status === "open").length,
      answered: all.filter((r) => r.partners.some((p) => p.response === "added")).length,
      waiting: all.filter((r) => r.status === "open" && r.partners.every((p) => !p.response)).length,
      closed: all.filter((r) => r.status !== "open").length,
      [ALL]: all.length,
    };
  }, [rows]);

  async function close(r, reopen) {
    try { await closeInventoryRequest(r.id, reopen); say(reopen ? "Reopened for 7 more days" : "Closed"); load(); }
    catch (e) { say(e.message); }
  }

  return (
    <div style={{ padding: 18, maxWidth: 980, width: "100%", margin: "0 auto" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 6 }}>
        <h1 style={{ fontSize: 21, fontWeight: 800, margin: 0, flex: 1 }}>Inventory requests</h1>
        <Btn sm onClick={load}><RefreshCw size={12} /> Refresh</Btn>
        <Btn variant="primary" onClick={() => setComposing(true)}><Plus size={14} /> Ask partners for a flat</Btn>
      </div>
      <p className="crm-mute" style={{ margin: "0 0 12px", fontSize: 12.5 }}>
        Partners get the request in their app (and on WhatsApp if you send it). They see what is needed, never who the client is. Open for 7 days.
      </p>
      <div style={{ display: "flex", gap: 5, flexWrap: "wrap", marginBottom: 12 }}>
        {FILTERS.map(([id, label]) => <Chip key={id} on={filter === id} onClick={() => setFilter(id)}>{label} · {counts[id] ?? 0}</Chip>)}
      </div>
      {rows === null && <Loading label="Loading requests…" />}
      {err && <Empty>{err}</Empty>}
      {rows && !err && shown.length === 0 && <Empty>No requests here yet. Ask partners from a Priority client, a partner, or the button above.</Empty>}
      {shown.map((r) => <RequestCard key={r.id} r={r} onClose={(reopen) => close(r, reopen)} />)}
      {composing && (
        <Suspense fallback={null}>
          <RequestInventorySheet cities={cityState?.cities ?? []} need={{ city: city === ALL ? cityState?.cities?.[0] : city }}
            onClose={() => { setComposing(false); load(); }} />
        </Suspense>
      )}
      {toast && <Toast message={toast} />}
    </div>
  );
}

const STATUS = { open: ["Open", C.accent], done: ["Closed", C.textDim], expired: ["Expired", C.textDim] };

function RequestCard({ r, onClose }) {
  const [st, tone] = STATUS[r.status] ?? STATUS.open;
  const added = r.partners.filter((p) => p.response === "added");
  const none = r.partners.filter((p) => p.response === "none").length;
  const [wa, setWa] = useState(() => new Set(r.partners.filter((p) => p.whatsapp_at).map((p) => p.user_id)));
  return (
    <div className="crm-card" style={{ padding: 12, marginBottom: 10, display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ display: "flex", gap: 8, alignItems: "flex-start", flexWrap: "wrap" }}>
        <div style={{ flex: 1, minWidth: 220 }}>
          <b style={{ fontSize: 14 }}>{r.line || "A flat"}</b>
          {r.note && <div className="crm-dim" style={{ fontSize: 12.5 }}>{r.note}</div>}
          <div className="crm-mute" style={{ fontSize: 11.5, marginTop: 2 }}>
            {r.city} · by {r.created_by?.split("@")[0]} · {relTime(r.created_at)}
            {r.client_id && <> · for <Link to={`/crm/clients?client=${r.client_id}`}>{r.client_name}</Link></>}
            {r.status === "open" ? ` · open until ${shortDate(r.expires_at)}` : r.closed_at ? ` · closed ${relTime(r.closed_at)}` : ""}
          </div>
        </div>
        <span className="crm-chip" style={{ pointerEvents: "none", color: tone }}>{st}</span>
        <span className="crm-chip" style={{ pointerEvents: "none" }}>{added.length} added · {none} none · {r.partners.length - added.length - none} waiting</span>
        {r.status === "open" ? <Btn sm onClick={() => onClose(false)}>Close</Btn> : <Btn sm onClick={() => onClose(true)}>Reopen</Btn>}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        {r.partners.map((p) => (
          <div key={p.user_id} style={{ display: "flex", gap: 8, alignItems: "center", padding: "6px 8px", borderRadius: 8, background: C.surface, flexWrap: "wrap" }}>
            <div style={{ flex: 1, minWidth: 160 }}>
              <b style={{ fontSize: 12.5 }}>{p.name || "Partner"}</b>
              <span className="crm-mute crm-num" style={{ fontSize: 11, marginLeft: 6 }}>{p.phone}</span>
              <div className="crm-mute" style={{ fontSize: 11 }}>
                {p.response === "added" ? `Added ${p.flats.length} flat${p.flats.length === 1 ? "" : "s"} · ${relTime(p.responded_at)}`
                  : p.response === "none" ? `Has none · ${relTime(p.responded_at)}`
                  : p.seen_at ? `Seen ${relTime(p.seen_at)} · no answer yet` : "Not opened yet"}
                {p.whatsapp_at ? " · WhatsApp sent" : ""}
              </div>
              {p.flats.map((f) => (
                <a key={f.property_id} href={`/property/${f.property_id}`} target="_blank" rel="noreferrer" style={{ display: "block", fontSize: 12, color: C.accent }}>
                  {f.line || flatCode(f.property_id)} · <FlatCode id={f.property_id} />{f.status !== "published" ? ` (${f.status})` : ""}
                </a>
              ))}
            </div>
            {r.status === "open" && (
              <a className={`crm-btn crm-btn--sm ${wa.has(p.user_id) ? "" : "crm-btn--wa"}`} style={{ textDecoration: "none" }}
                href={waLink(p.phone, requestWhatsAppText(r, p.name))} target="_blank" rel="noreferrer"
                onClick={() => { markRequestWhatsApp(r.id, p.user_id); setWa((s) => new Set(s).add(p.user_id)); }}>
                <MessageCircle size={12} /> {wa.has(p.user_id) ? "WhatsApp again" : "WhatsApp"}
              </a>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
