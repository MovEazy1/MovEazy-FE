/**
 * Owners asking MovEazy to connect them with a tenant or visitor (number_lock.sql
 * pn_connect). Owners never get those numbers; the request comes to whoever
 * handles the flat (else the city's Inventory Head; the super admin sees all).
 * Both numbers open here for the handler while the request is open.
 */
import { useCallback, useEffect, useState } from "react";
import { Phone } from "lucide-react";
import { supabase } from "../../lib/supabase";
import { Btn, C, Empty, shortDate } from "./crmUi";

const rpc = async (fn, args) => {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw error;
  return data;
};

export default function CrmOwnerConnects({ onCount }) {
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState("");
  const load = useCallback(async () => {
    try {
      const r = (await rpc("pn_connect_list", {})) ?? [];
      setRows(r);
      onCount?.(r.length);
    } catch (e) {
      setErr(e?.message || "Couldn't load.");
      setRows([]);
    }
  }, [onCount]);
  useEffect(() => { load(); }, [load]);

  const done = async (id) => {
    try { await rpc("pn_connect_done", { p_id: id }); load(); } catch (e) { setErr(e?.message || "Couldn't save."); }
  };

  if (!rows) return <Empty>Loading…</Empty>;
  return (
    <div className="crm-scroll" style={{ flex: 1, padding: 12 }}>
      {err && <p style={{ color: C.coral, fontSize: 13 }}>{err}</p>}
      {rows.length === 0 ? (
        <Empty>No owner is waiting to be connected.</Empty>
      ) : (
        <div style={{ display: "grid", gap: 11, gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))" }}>
          {rows.map((r) => (
            <div key={r.id} className="crm-card" style={{ padding: 14, display: "grid", gap: 8 }}>
              <div style={{ fontWeight: 700 }}>{r.owner_name || "An owner"} wants to talk to {r.person_name || "a visitor"}</div>
              <div style={{ fontSize: 12, color: C.textMute }}>
                {r.flat || r.property_id || "Their building"}{r.city ? ` · ${r.city}` : ""} · {shortDate(r.created_at)}
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {r.owner_phone && <a className="crm-btn crm-btn--sm" href={`tel:+91${String(r.owner_phone).slice(-10)}`}><Phone size={12} /> Call owner</a>}
                <a className="crm-btn crm-btn--sm" href={`tel:+91${String(r.phone).slice(-10)}`}><Phone size={12} /> Call {r.person_name ? r.person_name.split(" ")[0] : "them"}</a>
                <Btn sm variant="primary" onClick={() => done(r.id)}>Connected · done</Btn>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
