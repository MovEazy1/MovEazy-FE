/**
 * /moved-in/:token — the WhatsApp link the CRM sends once a client is closed.
 * Works signed out; the token is the client's.
 */
import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import MovEazyNav from "../../components/layout/MovEazyNav";
import { fetchMovedIn } from "../../lib/movedIn";
import MovedIn from "./MovedIn";

export default function MovedInPage() {
  const { token } = useParams();
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");

  const load = useCallback(async () => {
    try { setData(await fetchMovedIn(token)); } catch (e) { setErr(e?.message || "Could not load this page."); }
  }, [token]);
  useEffect(() => { load(); }, [load]);

  return (
    <div style={{ background: "#F4F2ED", minHeight: "100vh" }}>
      <MovEazyNav />
      {data?.ok ? (
        <MovedIn data={data} token={token} onReload={load} />
      ) : (
        <div style={{ maxWidth: 560, margin: "0 auto", padding: "40px 16px", color: "#04211D" }}>
          {err || data ? (
            <>
              <h1 style={{ fontSize: 24, margin: "0 0 8px" }}>This link isn't active</h1>
              <p style={{ color: "#5D6B67", lineHeight: 1.5 }}>{err || "It may have been replaced by a newer one. Ask the MovEazy team on WhatsApp for a fresh link."}</p>
              <Link to="/" style={{ color: "#0E7C68", fontWeight: 800 }}>Go to MovEazy</Link>
            </>
          ) : (
            <p style={{ color: "#5D6B67" }}>Loading…</p>
          )}
        </div>
      )}
    </div>
  );
}
