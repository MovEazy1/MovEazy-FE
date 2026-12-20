/**
 * The list of flats our team picked for one person.
 *
 *   /curated/:token — the link sent over WhatsApp. Works signed out, which is
 *                     the normal case: nobody is logged in when they tap a link
 *                     in a chat.
 *   /curated        — the same for a signed-in client coming back without the
 *                     link, resolved from their own account.
 *
 * Every flat is shown as its whole property page, one after another, with Like
 * and Not for me pinned below — and nothing about visits. Once each has an
 * answer they get the flats they liked with visit times to pick
 * (curated/CuratedSummary.jsx), and that is what the link opens on from then
 * on. Half way through, it opens on the next flat they haven't answered.
 *
 * Every answer goes to the CRM through the token (lib/curatedShares.js keeps
 * it until it is saved).
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Sparkles } from "lucide-react";
import PropertyModal from "../components/PropertyModal";
import CuratedSummary from "./curated/CuratedSummary";
import { useAuth } from "../context/AuthContext";
import { useLoginModal } from "../context/LoginModalContext";
import { fetchInventoryByIds, mapInventoryToListing } from "../lib/inventory";
import {
  answerCurated, askCurated, bookCuratedVisit, fetchMyCuratedProperties, flushCuratedAnswers, keepPickedSlot, openCuratedShare, takePickedSlot,
} from "../lib/curatedShares";
import { askMessage, nextOpen, splitAnswers } from "./curated/curatedFlow";
import { recordFlatView } from "../lib/flatInsights";
import { isListingSaved, toggleSavedListing } from "../lib/userActivity";
import { logSavedListingChange } from "../lib/crmSync";
import { setReaction } from "../lib/visits";
import { persistRequestedMoreFlats } from "../lib/userRequirements";
import { MOVEAZY_TEAM_WHATSAPP } from "../config/contactChannels";
import { dropPrerender } from "../lib/prerender";

const T = { ink: "#04211D", teal: "#0E7C68", text: "#171412", textDim: "#5c554e" };

function CountBanner({ position, total, agentName }) {
  return (
    <div
      role="status"
      style={{
        display: "flex", alignItems: "center", justifyContent: "center", gap: 8, flexShrink: 0,
        padding: "9px 14px", background: "#E4F6F1", color: "#0B6353",
        fontSize: 13, fontWeight: 700, textAlign: "center", lineHeight: "18px", borderBottom: "1px solid #CCE9E1",
      }}
    >
      <Sparkles size={15} strokeWidth={2.3} style={{ flexShrink: 0 }} />
      Flat {position} of {total}{agentName ? ` picked by ${agentName}` : " picked for you"}
    </div>
  );
}

export default function CuratedProperties() {
  const { token: routeToken } = useParams();
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const { openLogin } = useLoginModal();

  const [share, setShare] = useState(null);      // lib/curatedShares.js shape()
  const [listings, setListings] = useState([]);
  const [loading, setLoading] = useState(true);
  // What they have said about each flat: what the CRM held when the link
  // opened, plus every answer since.
  const [reactions, setReactions] = useState({});
  const [visits, setVisits] = useState({});
  const [at, setAt] = useState(-1);              // the flat being asked about; -1: the summary
  const [viewing, setViewing] = useState(null);  // a flat reopened from the summary
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState(null);      // { id, text }
  const [asked, setAsked] = useState({ visits: false, more: false });
  const [unsaved, setUnsaved] = useState(false);

  // The link is the key when there is one: signing in to book must not deal the list again.
  const uid = user?.uid || "";
  const who = routeToken ? "" : uid;
  const waiting = !routeToken && authLoading;
  useEffect(() => {
    if (waiting) return undefined;
    let alive = true;
    // No link and nobody signed in: there is no question to ask the server.
    if (!routeToken && !who) { setShare(null); setListings([]); setLoading(false); return undefined; }
    setLoading(true);
    (async () => {
      const res = await (routeToken ? openCuratedShare(routeToken) : fetchMyCuratedProperties());
      const ids = res.propertyIds || [];
      // Opened from the link, the homes came inside the page with the open.
      const rows = !ids.length ? [] : res.rows || await fetchInventoryByIds(ids);
      if (!alive) return;
      // Anything since taken down drops out: never ask about a home that is gone.
      const byId = new Map((rows || []).map((r) => [String(r.property_id), r]));
      const list = ids.map((id) => byId.get(String(id))).filter(Boolean).map(mapInventoryToListing).filter(Boolean);
      setShare(res);
      setListings(list);
      setReactions(res.reactions);
      setVisits(res.visits);
      setAsked({ visits: Boolean(res.visitHelpAt), more: Boolean(res.moreAskedAt) });
      setAt(nextOpen(list.map((l) => l.id), res.reactions));
    })()
      .catch(() => { if (alive) { setShare(null); setListings([]); } })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [routeToken, who, waiting]);

  // Drawn: the copy the link's HTML showed (api/_teamCuratedPrepaint.js) steps aside.
  useLayoutEffect(() => { if (!loading) dropPrerender(); }, [loading]);

  const token = share?.token || "";
  const save = useCallback(() => { if (token) void flushCuratedAnswers(token).then((ok) => setUnsaved(!ok)); }, [token]);
  // An answer that couldn't be saved earlier goes now, and whenever they are back online or on the page.
  useEffect(() => {
    if (!token) return undefined;
    save();
    const back = () => { if (document.visibilityState === "visible") save(); };
    window.addEventListener("online", save);
    document.addEventListener("visibilitychange", back);
    return () => { window.removeEventListener("online", save); document.removeEventListener("visibilitychange", back); };
  }, [token, save]);

  const ids = useMemo(() => listings.map((l) => l.id), [listings]);
  const current = at >= 0 ? listings[at] : null;

  // Each flat opened is that client's view of it, as if they had opened its own page.
  const seen = useRef(new Set());
  const shownId = viewing?.id || current?.id || "";
  useEffect(() => {
    if (!shownId || seen.current.has(shownId)) return;
    seen.current.add(shownId);
    recordFlatView(shownId, "link");
  }, [shownId]);

  const answer = useCallback((listing, reaction) => {
    setReactions((r) => ({ ...r, [listing.id]: reaction === "like" ? "liked" : "disliked" }));
    const saved = answerCurated(token, listing.id, reaction);
    void saved.then((ok) => setUnsaved(!ok));
    if (!uid) return;
    // The app's own record of it, after the list's: that one knows it came from the link.
    void saved.then(() => setReaction(uid, listing.id, reaction, null));
    if (isListingSaved(user, listing.id) !== (reaction === "like")) {
      const now = toggleSavedListing(user, listing.id, listing.title);
      void logSavedListingChange(user, listing.id, now, listing.title);
    }
  }, [token, uid, user]);

  const answerCurrent = (reaction) => {
    answer(current, reaction);
    setAt(nextOpen(ids, { ...reactions, [current.id]: reaction === "like" ? "liked" : "disliked" }, at));
  };

  const book = useCallback(async (propertyId, slotAt) => {
    if (!uid) {
      keepPickedSlot(token, propertyId, slotAt);
      openLogin({ title: "Sign in to book your visit", subtitle: "We'll book the time you picked as soon as you're in." });
      return;
    }
    setBusyId(propertyId);
    setError(null);
    try {
      const v = await bookCuratedVisit(token, propertyId, slotAt);
      setVisits((m) => ({ ...m, [propertyId]: v }));
      setReactions((r) => ({ ...r, [propertyId]: "visit_scheduled" }));
    } catch (e) {
      setError({ id: propertyId, text: e?.message || "Couldn't book that visit. Please try again." });
    } finally {
      setBusyId("");
    }
  }, [uid, token, openLogin]);

  // Back from signing in: the time they had picked.
  useEffect(() => {
    if (!uid || !token || loading) return;
    const p = takePickedSlot(token);
    if (p && ids.includes(p.propertyId)) void book(p.propertyId, p.slotAt);
  }, [uid, token, loading, ids, book]);

  const { liked, skipped } = useMemo(() => splitAnswers(listings, reactions, visits), [listings, reactions, visits]);
  const gone = useMemo(
    () => (share?.propertyIds || []).filter((id) => !ids.includes(id) && ["liked", "visit_scheduled"].includes(share.reactions[id])).length,
    [share, ids],
  );
  const firstName = String(share?.clientName || "").trim().split(/\s+/)[0];

  const ask = (kind) => {
    const list = kind === "visits" ? liked.filter((l) => !visits[l.id]) : liked;
    // In the tap itself, or the phone blocks it.
    window.open(`${MOVEAZY_TEAM_WHATSAPP}?text=${encodeURIComponent(askMessage(kind, { name: share?.clientName || "", liked: list }))}`, "_blank", "noopener");
    void askCurated(token, kind).then((ok) => { if (ok) setAsked((a) => ({ ...a, [kind]: true })); });
    if (kind === "more" && uid) void persistRequestedMoreFlats(uid);
  };

  if (loading) {
    return <div style={{ minHeight: "100dvh", display: "grid", placeItems: "center", background: "#fff", color: T.textDim }}>Opening your flats…</div>;
  }

  if (!listings.length) {
    const needsSignIn = !routeToken && !uid;
    return (
      <div style={{ minHeight: "100dvh", display: "grid", placeItems: "center", background: "#fff", padding: 24 }}>
        <div style={{ textAlign: "center", maxWidth: 400 }}>
          <h1 style={{ fontWeight: 800, fontSize: 23, margin: "0 0 10px", color: T.text }}>
            {needsSignIn ? "Sign in to see your flats" : "Nothing here yet"}
          </h1>
          <p style={{ color: T.textDim, fontSize: 14.5, lineHeight: 1.55, margin: "0 0 22px" }}>
            {needsSignIn
              ? "The homes our team picked for you are tied to your MovEazy account. The link we sent on WhatsApp opens them without signing in."
              : routeToken
                ? "This link has expired, or the homes on it are no longer available. Your MovEazy agent can send a fresh set."
                : "We haven't sent you a list yet. As soon as our team has homes that fit, they'll land here."}
          </p>
          <button
            type="button"
            onClick={() => (needsSignIn ? openLogin() : navigate("/"))}
            style={{ padding: "13px 26px", borderRadius: 999, border: "none", background: T.ink, color: "#fff", fontWeight: 700, fontSize: 14, cursor: "pointer" }}
          >
            {needsSignIn ? "Sign in" : "Back to MovEazy"}
          </button>
        </div>
      </div>
    );
  }

  if (current) {
    return (
      <div style={{ minHeight: "100dvh", background: T.ink }}>
        <PropertyModal
          property={current}
          onClose={() => {}}
          manageHistory={false}
          review={{ answer: reactions[current.id], onAnswer: answerCurrent, onBack: at > 0 ? () => setAt(at - 1) : null }}
          banner={<CountBanner position={at + 1} total={listings.length} agentName={share?.agentName} />}
        />
      </div>
    );
  }

  return (
    <>
      <CuratedSummary
        firstName={firstName} agentName={share?.agentName} liked={liked} skipped={skipped} visits={visits} gone={gone}
        busyId={busyId} error={error} asked={asked} unsaved={unsaved}
        onOpen={setViewing} onBook={(l, slot) => book(l.id, slot)} onAsk={ask} onRetry={save}
        onRemove={(l) => answer(l, "dislike")} onBringBack={(l) => answer(l, "like")}
      />
      {viewing && <PropertyModal property={viewing} onClose={() => setViewing(null)} review={{ closeLabel: "Back to my flats" }} />}
    </>
  );
}
