/**
 * /r/:code — a past client's share link. Keeps the code on this device (the
 * account is tagged Referred by them at sign-in — AuthContext) and sends the
 * friend on to find a flat.
 */
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Gift } from "lucide-react";
import MovEazyNav from "../../components/layout/MovEazyNav";
import { REFERRAL_AMOUNT, claimStoredReferral, referralOpen, storeReferral } from "../../lib/movedIn";
import { useAuth } from "../../context/AuthContext";

export default function ReferralLanding() {
  const { code } = useParams();
  const { user } = useAuth();
  const [who, setWho] = useState(null);

  useEffect(() => {
    storeReferral(code);
    referralOpen(code).then(setWho).catch(() => setWho({ ok: false }));
  }, [code]);
  // Already signed in (opened the link on their own phone): claim now.
  useEffect(() => { if (user) claimStoredReferral(); }, [user]);

  const amt = `₹${REFERRAL_AMOUNT.toLocaleString("en-IN")}`;
  const name = who?.ok && who.first_name !== "A friend" ? who.first_name : "";
  return (
    <div style={{ background: "#F4F2ED", minHeight: "100vh", color: "#04211D" }}>
      <MovEazyNav />
      <div style={{ maxWidth: 560, margin: "0 auto", padding: "28px 16px 48px", boxSizing: "border-box" }}>
        <div style={{ borderRadius: 24, padding: 22, color: "#F1F6F4", background: "radial-gradient(120% 120% at 100% 0%, #0E4B42 0%, #04211D 70%)" }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 800, color: "#6B4A06",
            background: "linear-gradient(180deg, #FCDC85, #F5C451)", padding: "5px 10px", borderRadius: 99 }}>
            <Gift size={14} /> {amt} off brokerage
          </span>
          <h1 style={{ fontSize: 28, lineHeight: 1.1, letterSpacing: "-.03em", margin: "14px 0 8px" }}>
            {name ? `${name} invited you to MovEazy` : "You've been invited to MovEazy"}
          </h1>
          <p style={{ margin: 0, color: "#A9C2BC", lineHeight: 1.5, fontSize: 15 }}>
            Tell us what you're looking for and we'll find homes that fit. Take a flat through MovEazy and you get {amt} off the brokerage.
          </p>
          <Link to="/find" style={{ display: "inline-block", marginTop: 18, background: "#5EEAD4", color: "#04211D", fontWeight: 800,
            padding: "13px 18px", borderRadius: 14, textDecoration: "none" }}>
            Find my flat
          </Link>
        </div>
      </div>
    </div>
  );
}
