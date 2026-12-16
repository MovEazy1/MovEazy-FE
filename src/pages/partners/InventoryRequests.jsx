/**
 * /requests — flats MovEazy is asking this partner for (city_inventory_head.sql).
 *
 * Each request is a need (type, areas, budget, move-in, furnishing), never the
 * client. "Add a flat for this" opens Add flat prefilled and links the flat back;
 * "Don't have one" tells the team. Open for 7 days, or until MovEazy closes it.
 */
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { PackageSearch, Plus } from "lucide-react";
import { Empty, Loading, TopBar, toast } from "./partnerUi";
import { pp } from "../../lib/partners";
import { answerNoFlat, fetchMyInventoryRequests } from "../../lib/inventoryHeads";

const ago = (d) => {
  const h = Math.round((Date.now() - new Date(d).getTime()) / 3600000);
  return h < 1 ? "just now" : h < 24 ? `${h}h ago` : `${Math.round(h / 24)}d ago`;
};

/** The add-flat form's prefill for a request: ?request=…&type=…&area=…&city=…&furnishing=… */
export function addFlatLink(r) {
  const q = new URLSearchParams({ request: r.id });
  if (r.flat_types?.[0]) q.set("type", r.flat_types[0]);
  if (r.areas?.[0]) q.set("area", r.areas[0]);
  if (r.city) q.set("city", r.city);
  if (r.furnishing) q.set("furnishing", r.furnishing);
  return pp(`/add/property?${q}`);
}

export default function InventoryRequests() {
  const navigate = useNavigate();
  const [rows, setRows] = useState(null);
  const [busy, setBusy] = useState("");
  const load = () => fetchMyInventoryRequests().then(setRows, (e) => { toast(e.message, "error"); setRows([]); });
  useEffect(() => { load(); }, []);

  async function none(r) {
    setBusy(r.id);
    try { await answerNoFlat(r.id); toast("Thanks — MovEazy knows you don't have one"); await load(); }
    catch (e) { toast(e.message, "error"); }
    finally { setBusy(""); }
  }

  const open = (rows ?? []).filter((r) => r.open);
  const past = (rows ?? []).filter((r) => !r.open);
  return (
    <>
      <TopBar title="Flats MovEazy needs" back />
      <div className="pz-pad">
        <p className="pz-meta" style={{ margin: "0 0 12px" }}>
          MovEazy has tenants looking for these. Have one? Add it — it goes live and the team sends it to them.
        </p>
        {!rows ? <Loading /> : !rows.length ? (
          <Empty>No requests right now. When MovEazy needs a flat you might have, it shows up here.</Empty>
        ) : (
          <>
            {open.map((r) => (
              <div key={r.id} className="pz-card" style={{ padding: 14, marginBottom: 10 }}>
                <div style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
                  <span className="pz-avatar" style={{ background: "#FFF3D6", color: "#8A6419" }}><PackageSearch size={16} /></span>
                  <div style={{ flex: 1 }}>
                    <strong style={{ display: "block", fontSize: 15 }}>{r.line || "A flat"}</strong>
                    {r.note && <div className="pz-meta" style={{ marginTop: 2 }}>{r.note}</div>}
                    <div className="pz-hint" style={{ marginTop: 4 }}>
                      {r.city} · asked {ago(r.created_at)}
                      {r.added > 0 ? ` · you added ${r.added}` : r.response === "none" ? " · you said you have none" : ""}
                    </div>
                  </div>
                </div>
                <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
                  <button type="button" className="pz-btn" style={{ flex: 1 }} onClick={() => navigate(addFlatLink(r))}>
                    <Plus size={15} /> {r.added > 0 ? "Add another" : "Add a flat for this"}
                  </button>
                  {!r.added && r.response !== "none" && (
                    <button type="button" className="pz-btn pz-btn--ghost" disabled={busy === r.id} onClick={() => none(r)}>Don&apos;t have one</button>
                  )}
                </div>
              </div>
            ))}
            {past.length > 0 && (
              <>
                <div className="pz-hint" style={{ margin: "16px 0 6px" }}>Closed</div>
                {past.map((r) => (
                  <div key={r.id} className="pz-card" style={{ padding: 12, marginBottom: 8, opacity: 0.6 }}>
                    <strong style={{ fontSize: 14 }}>{r.line || "A flat"}</strong>
                    <div className="pz-hint">{r.city} · {ago(r.created_at)}{r.added > 0 ? ` · you added ${r.added}` : ""}</div>
                  </div>
                ))}
              </>
            )}
          </>
        )}
      </div>
    </>
  );
}
