/**
 * One agreement a shop made, to read and download.
 *
 *   /agreement#<token>   the link the shop sends. Opens without signing in; the
 *                        button below puts it in the person's own app — tenant,
 *                        partner or owner.
 *   /rent/a/<id>         the same inside their app, once signed in.
 */
import { useEffect, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, Download } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { RentStyles } from "../components/rent/rentUi";
import AgreementPaper, { usePdf } from "../components/rent/AgreementPaper";
import { appOrigin, fetchMyDocument, fmtDate, openShared, tokenFromHash } from "../lib/rentAgreements";
import logo from "../assets/logo/moveazy-logo-mint-light.png";
import AgreeLine from "../components/AgreeLine";

const APP = { tenant: "Open in MovEazy", broker: "Open in MovEazy Partners", owner: "Open in MovEazy Owners" };

export default function AgreementView() {
  const { id } = useParams();
  const { hash } = useLocation();
  const { user, loading, loginWithGoogle } = useAuth();
  const token = id ? "" : tokenFromHash(hash);
  const [doc, setDoc] = useState(null);
  const [err, setErr] = useState("");
  const { make, busy, error } = usePdf(doc);

  useEffect(() => {
    document.title = "Your rent agreement | MovEazy";
    const m = document.createElement("meta");
    m.name = "robots";
    m.content = "noindex, nofollow";
    document.head.appendChild(m);
    return () => m.remove();
  }, []);

  const uid = user?.uid;
  useEffect(() => {
    if (id && !uid) return undefined;
    if (!id && !token) { setErr("This link is not complete. Ask the shop to send it again."); return undefined; }
    let alive = true;
    setErr("");
    (id ? fetchMyDocument(id) : openShared(token)).then(
      (d) => alive && setDoc(d),
      (e) => alive && setErr(/not valid|withdrawn|not found|not allowed/i.test(e?.message || "") ? e.message : "The agreement couldn't be opened. Check your internet and try again."));
    return () => { alive = false; };
  }, [id, token, uid]);

  const back = id && <Link to="/rent" className="ra-btn ghost av-ic" aria-label="Back to my agreements"><ArrowLeft size={18} /></Link>;
  return (
    <div className="av">
      <RentStyles />
      <style>{CSS}</style>
      <header className="av-top">
        {back}
        <img src={logo} alt="MovEazy" height="24" />
        {doc && <button type="button" className="ra-btn primary av-dl" disabled={Boolean(busy)} onClick={() => make()}><Download size={17} /> {busy ? "Making PDF…" : "Download PDF"}</button>}
      </header>
      <main className="av-in">
        {(err || error) && <div className="ra-err" role="alert">{err || error}</div>}
        {id && !loading && !user ? (
          <div className="ra-card"><p style={{ margin: "0 0 12px" }}>Sign in to see your agreement.</p>
            <button type="button" className="ra-btn primary" onClick={loginWithGoogle}>Sign in with Google</button>
            <AgreeLine style={{ textAlign: "left" }} /></div>
        ) : !doc ? !err && <div className="ra-muted" style={{ padding: 20 }}>Opening your agreement…</div> : (
          <>
            <h1 className="ra-h">Your rent agreement</h1>
            <p className="ra-sub">{doc.shop ? `Made by ${doc.shop}` : "Rental agreement"} · {doc.edited_at ? `Updated ${fmtDate(doc.edited_at)}` : fmtDate(doc.created_at)}</p>
            <AgreementPaper doc={doc} />
            {!id && APP[doc.role] && (
              <a className="ra-btn av-app" href={`${appOrigin(doc.role)}/rent#t=${token}`}>
                <span>{APP[doc.role]}<small>Keep this agreement in your app</small></span><ArrowRight size={18} />
              </a>
            )}
            <p className="ra-muted av-foot"><a href="https://www.moveazy.co.in/terms#rent-agreements">Terms &amp; Privacy</a></p>
          </>
        )}
      </main>
    </div>
  );
}

const CSS = `
.av{min-height:100vh;background:#F4F2ED}
.av-top{position:sticky;top:0;z-index:5;display:flex;align-items:center;gap:12px;padding:10px 16px;background:#fff;border-bottom:1px solid #e5e7eb}
.av-top img{height:24px;width:auto}
.av-dl{margin-left:auto;display:inline-flex;align-items:center;gap:7px}
.av-ic{padding:9px;display:grid;place-items:center}
.av-in{max-width:820px;margin:0 auto;padding:18px 14px 60px;color:#111827}
.av-app{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:16px;padding:15px 18px;background:#04211D;color:#fff;text-decoration:none;font-size:16px}
.av-app small{display:block;font-weight:500;font-size:13px;opacity:.75;margin-top:2px}
.av-foot{text-align:center;margin-top:18px}.av-foot a{color:inherit}`;
