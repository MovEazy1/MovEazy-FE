/**
 * Home-screen card in the tenant, partner and owner apps: a shop has made a
 * rent agreement with this person on it and they haven't opened it yet. Asked
 * for after the page has settled; nothing shows when there is none.
 */
import { useEffect, useState } from "react";
import { ChevronRight, FileSignature } from "lucide-react";
import { fetchNewAgreements, fmtINR } from "../../lib/rentAgreements";

export default function NewAgreementCard({ style }) {
  const [rows, setRows] = useState([]);
  useEffect(() => {
    let alive = true;
    const t = setTimeout(() => fetchNewAgreements().then((r) => alive && setRows(r), () => {}), 1200);
    return () => { alive = false; clearTimeout(t); };
  }, []);
  if (!rows.length) return null;
  const a = rows[0];
  const many = rows.length > 1;
  return (
    <a href={many ? "/rent" : `/rent/a/${a.id}`} style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 14px", borderRadius: 18, background: "#04211D",
      color: "#fff", textDecoration: "none", boxShadow: "0 10px 26px rgba(4,33,29,.22)", marginBottom: 14, minWidth: 0, ...style }}>
      <span style={{ width: 42, height: 42, borderRadius: 12, flex: "none", display: "grid", placeItems: "center", background: "rgba(255,255,255,.1)", color: "#5EEAD4" }}><FileSignature size={21} /></span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <b style={{ display: "block", fontSize: 15.5 }}>{many ? `${rows.length} new rent agreements` : "Your rent agreement is ready"}</b>
        <span style={{ display: "block", fontSize: 13, color: "rgba(255,255,255,.75)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {many ? "Tap to see them" : `${fmtINR(a.rent)} a month · ${a.address || a.shop || ""}`}
        </span>
      </span>
      <ChevronRight size={18} style={{ flex: "none", opacity: 0.7 }} />
    </a>
  );
}
