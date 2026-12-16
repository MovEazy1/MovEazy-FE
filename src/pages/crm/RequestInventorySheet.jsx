/**
 * "Ask partners for a flat" — the side panel that sends an inventory request
 * (city_inventory_head.sql). Opened from a Priority client (prefilled with their
 * requirement), from a partner (that partner ticked) or from Inventory requests.
 *
 * The partner sees the need only — never the client's name or number. After
 * sending: a "Send on WhatsApp" button per partner, which opens the sender's own
 * WhatsApp with the message ready (and is logged).
 */
import { useEffect, useMemo, useState } from "react";
import { MessageCircle, Send, X } from "lucide-react";
import { Btn, C, Chip, Empty, inr } from "./crmUi";
import { useAreas } from "../../lib/areas";
import { normalizeCity } from "../../lib/cities";
import { waLink } from "../../lib/partners";
import { createInventoryRequest, fetchRequestPartners, markRequestWhatsApp, requestWhatsAppText } from "../../lib/inventoryHeads";

const TYPES = ["1 RK", "1 BHK", "2 BHK", "3 BHK", "4 BHK"];
const FURNISH = ["Any", "Fully Furnished", "Semi Furnished", "Unfurnished"];

export default function RequestInventorySheet({ need = {}, cities = [], partnerId = null, onClose, onSent }) {
  const [city, setCity] = useState(() => normalizeCity(need.city) || cities[0] || "Bengaluru");
  const [areas, setAreas] = useState(() => need.areas ?? []);
  const [areaQ, setAreaQ] = useState("");
  const [types, setTypes] = useState(() => (need.flatTypes ?? []).filter(Boolean));
  const [bMin, setBMin] = useState(() => (need.budgetMin ? String(need.budgetMin) : ""));
  const [bMax, setBMax] = useState(() => (need.budgetMax ? String(need.budgetMax) : ""));
  const [moveIn, setMoveIn] = useState(need.moveIn || "");
  const [furnishing, setFurnishing] = useState(() => (FURNISH.includes(need.furnishing) ? need.furnishing : "Any"));
  const [note, setNote] = useState("");
  const [partners, setPartners] = useState(null);
  const [picked, setPicked] = useState(() => new Set(partnerId ? [partnerId] : []));
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(null); // { id, line, note, partners: [...] }
  const [waDone, setWaDone] = useState(() => new Set());
  const { names } = useAreas(city);

  const areaKey = areas.join("|");
  useEffect(() => {
    let live = true;
    setPartners(null);
    fetchRequestPartners(city, areas).then((r) => { if (live) setPartners(r); }, (e) => { if (live) { setPartners([]); setErr(e.message); } });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [city, areaKey]);

  const suggestions = useMemo(() => {
    const q = areaQ.trim().toLowerCase();
    if (!q) return [];
    return names.filter((n) => n.toLowerCase().includes(q) && !areas.includes(n)).slice(0, 6);
  }, [areaQ, names, areas]);

  const toggle = (set, v) => { const n = new Set(set); n.has(v) ? n.delete(v) : n.add(v); return n; };
  const addArea = (a) => { const v = a.trim(); if (v && !areas.includes(v)) setAreas([...areas, v]); setAreaQ(""); };

  const line = [types.join(" / "), areas.join(", "),
    bMin && bMax ? `${inr(bMin)}–${inr(bMax)}` : bMax ? `up to ${inr(bMax)}` : bMin ? `from ${inr(bMin)}` : "",
    furnishing !== "Any" ? furnishing.toLowerCase() : "", moveIn ? `by ${new Date(moveIn).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}` : ""]
    .filter(Boolean).join(" · ");

  async function send() {
    setErr("");
    if (!picked.size) { setErr("Tick at least one partner."); return; }
    if (!areas.length && !types.length && !bMax) { setErr("Say what is needed: an area, a flat type or a budget."); return; }
    setBusy(true);
    try {
      const id = await createInventoryRequest({
        city, clientId: need.clientId ?? null, areas, flatTypes: types, budgetMin: bMin, budgetMax: bMax, moveIn,
        furnishing: furnishing === "Any" ? "" : furnishing, note, partners: [...picked],
      });
      setSent({ id, line, note, partners: (partners ?? []).filter((p) => picked.has(p.user_id)) });
      onSent?.(id);
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  const title = need.clientName ? `Ask partners for ${need.clientName}` : "Ask partners for a flat";
  return (
    <div role="dialog" aria-label={title} style={{ position: "fixed", inset: 0, zIndex: 90, background: "rgba(16,34,30,.35)", display: "flex", justifyContent: "flex-end" }}
      onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} style={{ width: "min(560px, 100%)", height: "100%", background: C.bg, display: "flex", flexDirection: "column",
        boxShadow: "-12px 0 34px rgba(16,34,30,.18)" }}>
        <div className="crm-colhead"><b style={{ fontSize: 14 }}>{title}</b><Btn sm onClick={onClose}><X size={13} /> Close</Btn></div>
        <div style={{ flex: 1, overflowY: "auto", padding: 12, display: "flex", flexDirection: "column", gap: 12 }}>
          {sent ? (
            <>
              <div className="crm-card" style={{ padding: 12, background: C.accentSoft, borderColor: C.accent }}>
                <b>Sent to {sent.partners.length} partner{sent.partners.length === 1 ? "" : "s"}.</b>
                <div className="crm-dim" style={{ fontSize: 12.5, marginTop: 4 }}>{sent.line}</div>
                <div className="crm-mute" style={{ fontSize: 11.5, marginTop: 4 }}>
                  It is in their Partners app now, open for 7 days. They never see who the client is. Their answers show under Inventory requests.
                </div>
              </div>
              <span className="crm-label">Also send on WhatsApp</span>
              {sent.partners.map((p) => (
                <div key={p.user_id} className="crm-card" style={{ padding: 8, display: "flex", alignItems: "center", gap: 8 }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <b style={{ fontSize: 13 }}>{p.name || "Partner"}</b>
                    <div className="crm-mute crm-num" style={{ fontSize: 11 }}>{p.phone}{p.agency ? ` · ${p.agency}` : ""}</div>
                  </div>
                  <a className={`crm-btn crm-btn--sm ${waDone.has(p.user_id) ? "" : "crm-btn--wa"}`} style={{ textDecoration: "none" }}
                    href={waLink(p.phone, requestWhatsAppText({ line: sent.line, note: sent.note }, p.name))} target="_blank" rel="noreferrer"
                    onClick={() => { markRequestWhatsApp(sent.id, p.user_id); setWaDone((s) => new Set(s).add(p.user_id)); }}>
                    <MessageCircle size={12} /> {waDone.has(p.user_id) ? "Opened" : "Send on WhatsApp"}
                  </a>
                </div>
              ))}
              <Btn variant="primary" onClick={onClose}>Done</Btn>
            </>
          ) : (
            <>
              {cities.length > 1 && (
                <div>
                  <span className="crm-label">City</span>
                  <div style={{ display: "flex", gap: 5, flexWrap: "wrap", marginTop: 4 }}>
                    {cities.map((c) => <Chip key={c} on={city === c} onClick={() => { setCity(c); setPicked(new Set()); }}>{c}</Chip>)}
                  </div>
                </div>
              )}
              <div>
                <span className="crm-label">Flat type</span>
                <div style={{ display: "flex", gap: 5, flexWrap: "wrap", marginTop: 4 }}>
                  {TYPES.map((t) => <Chip key={t} on={types.includes(t)} onClick={() => setTypes(types.includes(t) ? types.filter((x) => x !== t) : [...types, t])}>{t}</Chip>)}
                </div>
              </div>
              <div>
                <span className="crm-label">Areas</span>
                <div style={{ display: "flex", gap: 5, flexWrap: "wrap", margin: "4px 0" }}>
                  {areas.map((a) => <Chip key={a} on onClick={() => setAreas(areas.filter((x) => x !== a))}>{a} ×</Chip>)}
                </div>
                <input className="crm-input" placeholder="Add an area…" value={areaQ} onChange={(e) => setAreaQ(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addArea(suggestions[0] || areaQ); } }} style={{ width: "100%" }} />
                {suggestions.length > 0 && (
                  <div style={{ display: "flex", gap: 5, flexWrap: "wrap", marginTop: 4 }}>
                    {suggestions.map((s) => <Chip key={s} onClick={() => addArea(s)}>+ {s}</Chip>)}
                  </div>
                )}
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <label style={{ flex: 1, minWidth: 120 }}><span className="crm-label">Budget from (₹)</span>
                  <input className="crm-input" inputMode="numeric" value={bMin} onChange={(e) => setBMin(e.target.value.replace(/\D/g, ""))} style={{ width: "100%" }} /></label>
                <label style={{ flex: 1, minWidth: 120 }}><span className="crm-label">Budget up to (₹)</span>
                  <input className="crm-input" inputMode="numeric" value={bMax} onChange={(e) => setBMax(e.target.value.replace(/\D/g, ""))} style={{ width: "100%" }} /></label>
                <label style={{ flex: 1, minWidth: 140 }}><span className="crm-label">Move-in by</span>
                  <input type="date" className="crm-input" value={moveIn} onChange={(e) => setMoveIn(e.target.value)} style={{ width: "100%" }} /></label>
              </div>
              <div>
                <span className="crm-label">Furnishing</span>
                <div style={{ display: "flex", gap: 5, flexWrap: "wrap", marginTop: 4 }}>
                  {FURNISH.map((f) => <Chip key={f} on={furnishing === f} onClick={() => setFurnishing(f)}>{f}</Chip>)}
                </div>
              </div>
              <label><span className="crm-label">Note for partners (optional)</span>
                <textarea className="crm-input" rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)}
                  placeholder="e.g. near the metro, pets allowed, family" style={{ width: "100%", resize: "vertical" }} /></label>
              {line && <div className="crm-card" style={{ padding: 8, fontSize: 12.5 }}><span className="crm-mute">Partners see: </span>{line}{note ? ` — ${note}` : ""}</div>}

              <div>
                <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                  <span className="crm-label" style={{ flex: 1 }}>Partners in {city} · {picked.size} ticked</span>
                  {partners?.some((p) => p.in_areas > 0) && (
                    <Btn sm onClick={() => setPicked(new Set(partners.filter((p) => p.in_areas > 0).map((p) => p.user_id)))}>Tick those with flats in these areas</Btn>
                  )}
                  {partners?.length > 0 && <Btn sm onClick={() => setPicked(new Set(partners.map((p) => p.user_id)))}>Tick all</Btn>}
                  {picked.size > 0 && <Btn sm onClick={() => setPicked(new Set())}>Clear</Btn>}
                </div>
                {partners === null && <div className="crm-mute" style={{ fontSize: 12, padding: 8 }}>Loading partners…</div>}
                {partners?.length === 0 && <Empty pad={16}>No approved partners work {city} yet.</Empty>}
                <div style={{ display: "flex", flexDirection: "column", gap: 4, marginTop: 6 }}>
                  {(partners ?? []).map((p) => (
                    <label key={p.user_id} className="crm-card" style={{ padding: 8, display: "flex", gap: 8, alignItems: "center", cursor: "pointer",
                      borderColor: picked.has(p.user_id) ? C.accent : C.line, background: picked.has(p.user_id) ? C.accentSoft : C.bg }}>
                      <input type="checkbox" checked={picked.has(p.user_id)} onChange={() => setPicked((s) => toggle(s, p.user_id))} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <b style={{ fontSize: 13 }}>{p.name || "Partner"}</b>
                        <span className="crm-mute crm-num" style={{ fontSize: 11, marginLeft: 6 }}>{p.phone}</span>
                        <div className="crm-mute" style={{ fontSize: 11 }}>
                          {p.flats} live flat{p.flats === 1 ? "" : "s"} in {city}{p.in_areas > 0 ? ` · ${p.in_areas} in these areas` : ""}
                          {p.last_request ? ` · last asked ${new Date(p.last_request).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}` : ""}
                        </div>
                      </div>
                    </label>
                  ))}
                </div>
              </div>
              {err && <div style={{ color: C.coral, fontSize: 12.5 }}>{err}</div>}
            </>
          )}
        </div>
        {!sent && (
          <div style={{ padding: 12, borderTop: `1px solid ${C.line}` }}>
            <Btn variant="primary" disabled={busy} onClick={send} style={{ width: "100%" }}>
              <Send size={13} /> {busy ? "Sending…" : `Send to ${picked.size || ""} partner${picked.size === 1 ? "" : "s"}`}
            </Btn>
          </div>
        )}
      </div>
    </div>
  );
}
