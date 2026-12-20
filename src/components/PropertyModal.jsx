import { lazy, Suspense, useState, useEffect, useRef, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { coverPhoto, isVideoUrl, orderListingMediaViewer } from "../lib/listingMedia";
import { formatPostedAgo } from "../lib/formatTime";
import { shareListing } from "../lib/shareListing";
import { useAuth } from "../context/AuthContext";
import { useBackClose } from "../hooks/useBackClose";
import { useSnapTrack } from "../hooks/useSnapTrack";
import useViewEngagement from "../hooks/useViewEngagement";
import { getListingPrivateData, isListingPubliclyVisible } from "../lib/firestoreStore";
import { canReadListingPrivatePhones } from "../lib/accessControl";
import { isSupabaseConfigured } from "../lib/supabase";
import {
  ArrowLeft, Share2, Heart, BedDouble, Users, Home as HomeIcon, CalendarDays,
  MapPin, ChevronRight, CalendarCheck, Images, Maximize2, ThumbsDown,
} from "lucide-react";
// From public/, at a fixed address: a flat page opened from a link drew it
// already (api/property-page.js), so this is the same file, not a second one.
const logoMint = "/moveazy-logo-mint-dark.png";
import { useLoginModal } from "../context/LoginModalContext";
import { bookIndividual, fetchBookingForProperty, fetchOpenVisitsForProperty, requestNextAvailableVisit } from "../lib/visits";
import { findNearbyListings } from "../lib/geo";
import { isListingSaved, toggleSavedListing } from "../lib/userActivity";
import { logSavedListingChange } from "../lib/crmSync";
import { buildBrokerWhatsAppUrl, logBrokerWhatsAppContact } from "../lib/brokerWhatsApp";
import { fetchPartnerFlatIds, reportContactTap } from "../lib/websiteLeads";
import { autoDeposit } from "../lib/deposit";
import { thumbUrl } from "../lib/imageShrink";
import ThumbImg from "./ThumbImg";
import SharpenedImg from "./SharpenedImg";
import { floorLabel as floorName } from "../lib/buildings";

// Full screen, loaded on the first tap of a photo.
const PhotoViewer = lazy(() => import("./PhotoViewer"));

/**
 * The listing view's palette — MovEazy's emerald, not the slate-and-red mix this
 * screen had grown. Declared once so a colour can't drift per section again.
 */
const T = {
  ink: "#04211D",        // header and deep surfaces
  inkSoft: "#0A3A33",
  teal: "#0E7C68",       // primary action
  tealDark: "#0B6353",
  mint: "#5EEAD4",       // accent on dark grounds
  mintSoft: "#E4F6F1",   // accent tint on light grounds
  cream: "#F7FAF8",      // page ground
  card: "#FFFFFF",
  line: "#DCE8E5",
  lineSoft: "#EDF3F1",
  text: "#12211E",
  textDim: "#4A5B57",
  textMute: "#7A8F8A",
  gold: "#B0740F",
  goldSoft: "#FBF3E4",
  coral: "#CC3F28",
  coralSoft: "#FBEEEB",
};

/** Viewing hours a lister would plausibly agree to. */
const SUGGEST_HOURS = [9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19];

const hourLabel = (h) => {
  const period = h >= 12 ? "PM" : "AM";
  const twelve = h % 12 === 0 ? 12 : h % 12;
  return `${twelve}:00 ${period}`;
};

/**
 * "Suggest Date & Time" — pick a day, then a time on that day.
 *
 * Replaces a free-text box that accepted anything: "tomorrow eve", "asap",
 * "5", each of which someone then had to interpret before they could act on
 * it. Reports a formatted string upward so the request it feeds is unchanged.
 */
function SuggestDateTime({ value, onChange, tokens }) {
  const T = tokens;
  const [open, setOpen] = useState(false);
  const [day, setDay] = useState(null);

  const days = useMemo(() => {
    const out = [];
    const base = new Date();
    for (let i = 0; i < 14; i++) {
      const d = new Date(base);
      d.setDate(base.getDate() + i);
      d.setHours(0, 0, 0, 0);
      out.push(d);
    }
    return out;
  }, []);

  const dayLabel = (d, i) => {
    if (i === 0) return "Today";
    if (i === 1) return "Tomorrow";
    return d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
  };

  const choose = (d, hour) => {
    const picked = new Date(d);
    picked.setHours(hour, 0, 0, 0);
    onChange(
      `${picked.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" })}, ${hourLabel(hour)}`,
      picked.toISOString(),
    );
    setOpen(false);
    setDay(null);
  };

  const chip = (on) => ({
    padding: "8px 12px", borderRadius: 999, fontSize: 12.5, fontWeight: 700,
    cursor: "pointer", whiteSpace: "nowrap",
    background: on ? T.mintSoft : "#fff",
    border: `1.5px solid ${on ? T.teal : T.line}`,
    color: on ? T.teal : T.textDim,
  });

  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        style={{
          width: "100%", padding: "12px 14px", borderRadius: 8, cursor: "pointer",
          display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10,
          border: `1px solid ${value ? T.teal : T.line}`,
          background: "#fff", color: value ? T.text : T.textMute,
          fontSize: 14, fontWeight: value ? 700 : 500, textAlign: "left",
        }}
      >
        {value || "Suggest Date & Time"}
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"
          style={{ flexShrink: 0, transform: open ? "rotate(180deg)" : "none", transition: "transform .15s" }}>
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {open && (
        <div style={{ marginTop: 8, border: `1px solid ${T.line}`, borderRadius: 10, padding: 10, background: T.cream }}>
          <p style={{ margin: "0 0 7px", fontSize: 11.5, fontWeight: 700, color: T.textMute, letterSpacing: ".04em" }}>
            {day ? "PICK A TIME" : "PICK A DAY"}
          </p>

          {!day ? (
            <div style={{ display: "flex", gap: 7, flexWrap: "wrap", maxHeight: 132, overflowY: "auto" }}>
              {days.map((d, i) => (
                <button key={d.toISOString()} type="button" onClick={() => setDay(d)} style={chip(false)}>
                  {dayLabel(d, i)}
                </button>
              ))}
            </div>
          ) : (
            <>
              <div style={{ display: "flex", gap: 7, flexWrap: "wrap", maxHeight: 132, overflowY: "auto" }}>
                {SUGGEST_HOURS.map((h) => (
                  <button key={h} type="button" onClick={() => choose(day, h)} style={chip(false)}>
                    {hourLabel(h)}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setDay(null)}
                style={{ marginTop: 9, fontSize: 12, fontWeight: 700, color: T.teal, background: "none", border: "none", cursor: "pointer", padding: 0 }}
              >
                ← Back to days
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * The blurred backdrop behind a photo. Blurred this much, the 480 px
 * thumbnail (~30 KB) looks the same as the full photo (~270 KB) — and it is
 * the largest thing on the page, so it decides how fast the page looks
 * loaded. A photo without a thumbnail yet falls back to itself.
 */
function BlurredBackdrop({ src, blur, brightness, priority }) {
  const [url, setUrl] = useState(() => thumbUrl(src));
  return (
    <img src={url} alt="" fetchPriority={priority ? "high" : undefined} onError={() => { if (url !== src) setUrl(src); }}
      style={{ position: "absolute", width: "115%", height: "115%", objectFit: "cover", filter: `blur(${blur}px) brightness(${brightness})`, opacity: 0.9 }} />
  );
}

const reviewBtn = {
  flex: 1, display: "flex", alignItems: "center", justifyContent: "center", gap: 9, padding: "14px 10px", borderRadius: 12,
  fontSize: 16, fontWeight: 700, lineHeight: "24px", cursor: "pointer", fontFamily: "inherit",
};

function MediaElement({ src, alt, style, firstImage, priority = false }) {
  if (!src) return null;
  if (isVideoUrl(src)) {
    return (
      <div style={{ position: "relative", width: "100%", height: "100%", overflow: "hidden", display: "flex", justifyContent: "center", alignItems: "center" }}>
        {firstImage && <BlurredBackdrop src={firstImage} blur={30} brightness={0.8} priority={priority} />}
        <video src={src} style={{ ...style, objectFit: "contain", maxWidth: "100%", maxHeight: "100%", position: "relative", zIndex: 1 }} controls playsInline preload="metadata" />
      </div>
    );
  }
  return (
    <div style={{ position: "relative", width: "100%", height: "100%", overflow: "hidden", display: "flex", justifyContent: "center", alignItems: "center" }}>
      {/* Blurred background layer */}
      <BlurredBackdrop src={src} blur={25} brightness={0.85} priority={priority} />
      {/* Main image layer: the first photo straight away, the others as they come near. */}
      <SharpenedImg src={src} alt={alt} loading={priority ? "eager" : "lazy"} style={{ ...style, objectFit: "contain", position: "relative", zIndex: 1, maxWidth: "100%", maxHeight: "100%" }} />
    </div>
  );
}

/**
 * @param {boolean} initialShowVisitForm Opened by "Schedule a Visit" rather than
 *   by tapping the card — land on the booking panel instead of the photos.
 * @param {{ note: string, onRequest: (property) => void }} visitRequest Visits
 *   go to someone else than the lister's slots — a broker's QR page: one
 *   "Request a visit" button instead of the booking form.
 * @param {React.ReactNode} banner A strip above the photos, for context the
 *   surface that opened this knows and the listing doesn't ("3 of 23 homes we
 *   shortlisted for you").
 * @param {{ answer?: string, onAnswer?: (reaction: "like"|"dislike") => void,
 *   onBack?: () => void, closeLabel?: string }} review The flat as a page of a
 *   curated list (pages/CuratedProperties.jsx): the whole property, full
 *   screen, with Like / Not for me pinned below and nothing about visits. With
 *   `closeLabel` and no `onAnswer` it is only looked at, and that button closes it.
 */
/**
 * Something a person can act on, never the database's own words.
 *
 * A booking that failed a not-null constraint reached a customer as
 * 'null value in column "property_id" of relation "visit_bookings" violates
 * not-null constraint' — our schema, in an alert, to somebody trying to see a
 * flat. Postgres errors carry a code; anything with one is ours to read in the
 * console and not theirs to read on screen.
 */
function bookingErrorMessage(err, fallback) {
  const raw = String(err?.message || "");
  const isDatabase = Boolean(err?.code) || /relation|constraint|column |violates|duplicate key/i.test(raw);
  if (raw && !isDatabase) return raw;
  return fallback;
}

export default function PropertyModal({
  property, onClose, listings = [], onSelectListing, onSavedChange, onVisitBooked,
  initialShowVisitForm = false, banner = null, manageHistory = true, visitRequest = null, review = null,
}) {
  const inReview = Boolean(review);
  const { user } = useAuth();
  const { openLogin } = useLoginModal();

  /**
   * This home's id, whatever the caller called it.
   *
   * Most surfaces pass a mapped listing, where it is `id`. A saved-listing
   * snapshot keeps the id in a sibling field and the object itself may only
   * carry a title, so `property.id` was undefined and every booking from
   * there failed at the database. Read once, here, rather than at each of the
   * three call sites that book.
   */
  const propertyId = String(
    property?.id ?? property?.property_id ?? property?.listingId ?? "",
  ).trim();
  const [visitForm, setVisitForm] = useState({ time: "", timeISO: "" });
  const [visitSuccess, setVisitSuccess] = useState("");
  // The times the lister has actually published. Only these are offered — the
  // alternative is asking a renter to invent a time nobody agreed to.
  const [visitSlots, setVisitSlots] = useState([]);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [chosenSlot, setChosenSlot] = useState("");
  /** Which day's times are open. "" until one is tapped. */
  const [openDay, setOpenDay] = useState("");
  const [booking, setBooking] = useState(false);
  const [isMobile, setIsMobile] = useState(typeof window !== "undefined" ? window.innerWidth <= 768 : false);
  // This account's own booking for this property, if one already exists — the
  // upsert in bookIndividual/requestNextAvailableVisit already stops a second
  // row from being created, but nothing was checking for it on the way in, so
  // a returning visitor just saw the empty picker again instead of what they'd
  // already booked.
  const [myBooking, setMyBooking] = useState(null);
  const [myBookingLoading, setMyBookingLoading] = useState(false);

  useEffect(() => {
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = "unset"; };
  }, []);

  useEffect(() => {
    if (!property?.id || inReview) return undefined; // no visits in a curated list
    let alive = true;
    setSlotsLoading(true);
    setChosenSlot("");
    setOpenDay("");
    fetchOpenVisitsForProperty(property.id, { days: 21 })
      .then((rows) => { if (alive) setVisitSlots(rows || []); })
      .catch(() => { if (alive) setVisitSlots([]); })
      .finally(() => { if (alive) setSlotsLoading(false); });
    return () => { alive = false; };
  }, [property?.id, inReview]);

  useEffect(() => {
    if (!property?.id || !user?.uid || inReview) { setMyBooking(null); return; }
    let alive = true;
    setMyBookingLoading(true);
    fetchBookingForProperty(user.uid, property.id)
      .then((row) => { if (alive) setMyBooking(row); })
      .finally(() => { if (alive) setMyBookingLoading(false); });
    return () => { alive = false; };
  }, [property?.id, user?.uid, inReview]);

  /**
   * The next five days the lister has opened, each with its own times.
   *
   * Showing the next five *slots* meant five consecutive hours of one morning:
   * a renter free only at the weekend saw nothing that suited and assumed the
   * flat had no availability. Days first, times second, matches how someone
   * actually decides — which day can I go, then when.
   */
  const visitDays = useMemo(() => {
    const byDay = new Map();
    for (const slot of visitSlots) {
      if (!slot?.slot_at) continue;
      const d = new Date(slot.slot_at);
      if (Number.isNaN(d.getTime())) continue;
      // Local calendar day: through UTC, an evening slot lands on the day before.
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      if (!byDay.has(key)) byDay.set(key, []);
      byDay.get(key).push(slot);
    }
    return [...byDay.entries()]
      .map(([key, slots]) => ({
        key,
        slots: slots.sort((a, b) => new Date(a.slot_at) - new Date(b.slot_at)),
      }))
      .sort((a, b) => a.key.localeCompare(b.key))
      .slice(0, 5);
  }, [visitSlots]);

  const dayLabel = (key) => {
    const d = new Date(`${key}T00:00`);
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const diff = Math.round((d - today) / 86400000);
    if (diff === 0) return "Today";
    if (diff === 1) return "Tomorrow";
    return d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
  };

  const timeOnly = (iso) =>
    new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true });


  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth <= 768);
    onResize();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  /** How much room the app's own bottom nav needs, if this page has one. */
  const [bottomInset, setBottomInset] = useState(0);
  useEffect(() => {
    const bar = document.querySelector(".mzn-bottombar");
    setBottomInset(bar ? Math.round(bar.getBoundingClientRect().height) : 0);
  }, [isMobile]);

  const [isSaved, setIsSaved] = useState(false);
  const [shareNote, setShareNote] = useState("");
  const shareTimer = useRef(null);
  useEffect(() => () => clearTimeout(shareTimer.current), []);
  // The photos swipe like a post (hooks/useSnapTrack.js); a tap opens them full screen.
  const photoTrack = useSnapTrack();
  const { index: activeMediaIndex, goTo: goToPhoto } = photoTrack;
  // Time on it and photos seen: the tenant's view of this property (tenant_views.sql).
  useViewEngagement(propertyId, activeMediaIndex);
  const [viewerAt, setViewerAt] = useState(null);
  /**
   * "3 days ago" — how fresh a listing is, from created_at. Computed in an
   * effect rather than during render: reading the clock while rendering is
   * impure, and the value would drift between renders of the same view.
   */
  const [postedAgo, setPostedAgo] = useState("");
  useEffect(() => {
    setPostedAgo(formatPostedAgo(property?.postedAt));
  }, [property?.postedAt]);

  const [resolvedBrokerPhone, setResolvedBrokerPhone] = useState("");

  // A partner's flat: "Ask the broker to call me" — their website lead, no number shown.
  const [partnerFlat, setPartnerFlat] = useState(false);
  const [callbackAsked, setCallbackAsked] = useState(false);
  useEffect(() => {
    let alive = true;
    setCallbackAsked(false);
    fetchPartnerFlatIds().then((ids) => { if (alive) setPartnerFlat(ids.partner.has(String(property?.id || ""))); });
    return () => { alive = false; };
  }, [property?.id]);
  const askCallback = () => {
    if (!user) { openLogin?.({ title: "Sign in to get a call", subtitle: "The broker will call you about this flat." }); return; }
    setCallbackAsked(true);
    void reportContactTap(property.id, "callback");
  };

  useEffect(() => {
    let cancelled = false;
    const id = property?.id;
    if (!id || !isSupabaseConfigured || !user || !canReadListingPrivatePhones(user, property)) {
      setResolvedBrokerPhone("");
      return undefined;
    }
    (async () => {
      try {
        const priv = await getListingPrivateData(String(id));
        const line = String(priv?.agentPhone || priv?.ownerPhone || "").trim();
        if (!cancelled) setResolvedBrokerPhone(line);
      } catch {
        if (!cancelled) setResolvedBrokerPhone("");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [property?.id, property, user]);

  const handleShare = async () => {
    if (await shareListing(property) !== "copied") return; // the share sheet, or WhatsApp, says it itself
    setShareNote("Link copied. Paste it in any chat.");
    clearTimeout(shareTimer.current);
    shareTimer.current = setTimeout(() => setShareNote(""), 2600);
  };

  // The Like bar stays put as the next flat comes in under the same thumb: a
  // double tap must not answer for a flat nobody has seen yet.
  const [answerReady, setAnswerReady] = useState(false);
  useEffect(() => {
    if (!inReview) return undefined;
    setAnswerReady(false);
    const t = setTimeout(() => setAnswerReady(true), 600);
    return () => clearTimeout(t);
  }, [property?.id, inReview]);

  const scrollRef = useRef(null);

  useEffect(() => {
    if (!property?.id) return;
    goToPhoto(0, false);
    setViewerAt(null);
    // Opened on the booking panel? Then this would scroll away from the very
    // thing they asked for, and its smooth animation would win the race.
    if (initialShowVisitForm) return;
    scrollRef.current?.scrollTo({ top: 0, behavior: inReview ? "auto" : "smooth" });
  }, [property?.id, initialShowVisitForm, goToPhoto, inReview]);

  useEffect(() => {
    if (!property?.id) return;
    setIsSaved(isListingSaved(user, property.id));
  }, [user, property?.id]);

  const nearbyListings = useMemo(() => {
    if (!property || !Number.isFinite(Number(property.lat)) || !Number.isFinite(Number(property.lng))) return [];
    return findNearbyListings(
      { lat: Number(property.lat), lng: Number(property.lng) },
      listings.filter(isListingPubliclyVisible),
      { excludeId: property.id, limit: 4, maxKm: 35 }
    );
  }, [property?.id, property?.lat, property?.lng, listings]);

  /**
   * Opened by a "Schedule a Visit" button, not by tapping the card. Three call
   * sites passed this prop and nothing here read it, so every one of them
   * landed the renter on the photo gallery and left them to find the booking
   * panel themselves. The frame's wait is for the panel to exist to scroll to.
   */
  useEffect(() => {
    if (!initialShowVisitForm || !property?.id) return undefined;
    // Twice, a beat apart: the photos above the panel load at their own pace and
    // move it while they do, so the first scroll lands short on a slow
    // connection and the second one corrects it. Instant, not smooth — the
    // card's own entrance animation is still running, and it cancels a smooth
    // scroll mid-flight, which left the renter on the photos after all.
    const timers = [160, 520].map((ms) =>
      setTimeout(() => {
        document.getElementById("book")?.scrollIntoView({ block: "center" });
      }, ms),
    );
    return () => timers.forEach(clearTimeout);
  }, [initialShowVisitForm, property?.id]);

  /**
   * Back closes the property, not the page.
   *
   * This view is an overlay owned by whatever opened it — the swipe deck, the
   * curated shortlist, a profile card — none of which are routes. Without a
   * history entry of its own, pressing back (or swiping right on a phone) threw
   * the whole page away: someone three cards into their matches who opened one
   * and pressed back landed on the homepage with their place in the deck gone.
   *
   * A surface that already gives the property a route of its own — /property/:id,
   * or the map's ?listingId= — passes manageHistory={false}: there, routing does
   * this job and a second entry would only cost a wasted back press.
   */
  useBackClose(manageHistory, onClose, "property");

  const brokerCallLine = String(resolvedBrokerPhone || property?.contact || "").trim();
  const brokerWhatsAppUrl = useMemo(() => {
    if (!property || !brokerCallLine) return null;
    return buildBrokerWhatsAppUrl({ user, property, privatePhone: resolvedBrokerPhone });
  }, [brokerCallLine, user, property, resolvedBrokerPhone]);

  if (!property) return null;

  const showBrokerDirectLine = Boolean(brokerCallLine && user && canReadListingPrivatePhones(user, property));

  const offMarket = !isListingPubliclyVisible(property);

  const PLACEHOLDER_IMAGE = "https://images.unsplash.com/photo-1522708323590-d24dbb6b0267?auto=format&fit=crop&q=80&w=1000";
  const rawMedia = Array.isArray(property.images) && property.images.length > 0 ? property.images : [property.image];
  const cleaned = rawMedia
    .map((u) => String(u ?? "").trim())
    .filter((u) => u.length > 0 && u !== "undefined" && u !== "null");
  const uniqueMedia = [...new Set(cleaned)];
  // Applied again here rather than trusted from upstream: this modal is opened
  // from the map, a share link and the CRM, and only one of those paths is
  // guaranteed to have come through mapInventoryToListing. Ordering is
  // idempotent, so a second pass costs nothing.
  // Viewer order, not storage order: the walkthrough leads on the property
  // page itself (orderListingMediaViewer); photos follow in the poster's
  // order. Covers and share cards still come from coverPhoto, untouched.
  const ordered = orderListingMediaViewer(uniqueMedia);
  const images = ordered.length > 0 ? ordered : [PLACEHOLDER_IMAGE];
  const firstImageUrl = coverPhoto(images) || PLACEHOLDER_IMAGE;

  const numericRent = Number(String(property.monthlyRent || property.rent || "0").replace(/[^0-9.]/g, "")) || 0;
  const parseMoney = (raw) => {
    const s = String(raw ?? "").trim();
    if (!s) return null;
    // If the value contains letters (like "3 months", "Including"), don't parse as number
    if (/[a-zA-Z]/.test(s)) return null;
    const n = Number(s.replace(/[^0-9.]/g, ""));
    return Number.isFinite(n) && n > 0 ? n : null;
  };
  const depositFromField = parseMoney(property.securityDeposit);
  const maintenanceFromField = parseMoney(property.maintenanceCost);
  // Listings now always carry one (3.5 × rent when the poster left it blank,
  // lib/deposit.js); the same figure stands in for anything older.
  const securityDeposit = depositFromField ?? autoDeposit(numericRent);
  // Maintenance is whatever the lister quoted, or nothing at all. It used to
  // default to 8% of rent, which put a monthly charge on every listing that
  // nobody had asked for and the owner would then have to deny. Read through
  // maintenanceSidebar below, which is blank when there is no figure.
  // A figure we derived is not a figure the owner quoted. Say which is which
  // rather than presenting our arithmetic as the listing's terms.
  const depositIsEstimate = depositFromField == null;
  const formatInr = (n) => `₹ ${Number(n || 0).toLocaleString("en-IN")}`;
  /** Just the amount — the "per month" is a separate label everywhere it shows. */
  const toggleSave = () => {
    const now = toggleSavedListing(user, property.id, property.title);
    setIsSaved(now);
    void logSavedListingChange(user, property.id, now, property.title);
    onSavedChange?.();
  };

  const photoBtnStyle = {
    position: "absolute", top: "12px", zIndex: 3,
    width: "38px", height: "38px", borderRadius: "50%",
    background: "rgba(255,255,255,0.94)", color: T.text,
    border: "none", display: "flex", alignItems: "center", justifyContent: "center",
    cursor: "pointer", boxShadow: "0 2px 10px rgba(4,33,29,0.18)",
  };

  const rentDisplay = numericRent > 0 ? formatInr(numericRent) : String(property.price || "—").replace(/\s*\/\s*mo\b/i, "");
  // Show raw string (e.g. "3 months") if it contains text, otherwise format as INR
  const rawDeposit = String(property.securityDeposit || "").trim();
  
  // Robust deposit display logic
  let finalDeposit = "";
  if (rawDeposit) {
    if (/[a-zA-Z]/.test(rawDeposit)) {
      finalDeposit = rawDeposit; // e.g. "3 months"
    } else {
      const num = Number(rawDeposit.replace(/[^0-9.]/g, ""));
      if (num > 0 && num <= 15) {
        finalDeposit = `${num} months`; // Auto-append months for small numbers
      } else {
        finalDeposit = formatInr(num); // Format as currency for large numbers
      }
    }
  } else {
    finalDeposit = formatInr(securityDeposit);
  }

  const depositSidebar = finalDeposit;
  // Blank when the lister didn't quote one — the row is then dropped entirely.
  const maintenanceSidebar =
    maintenanceFromField != null
      ? formatInr(maintenanceFromField)
      : String(property.maintenanceCost || "").trim();
  const dash = (v) => {
    if (v == null || v === "") return "—";
    if (Array.isArray(v) && v.length === 0) return "—";
    return String(v);
  };
  const amenities = property.amenities && property.amenities.length ? property.amenities : [];
  const furnishings = property.furnishings && property.furnishings.length ? property.furnishings : [];
  // Who listed this home — shown consistently as a badge (owner / broker / tenant).
  const listedByRaw = String(
    property.postedBy || property.posted_by || property.listedBy || property.listerType || ""
  ).toLowerCase();
  const listedByLabel =
    listedByRaw === "broker" ? "Broker" : listedByRaw === "tenant" ? "Tenant" : listedByRaw === "owner" ? "Owner" : "";
  /** A real date if the listing gave one, otherwise its availability wording. */
  // A date as the rest of the page writes one ("1 Nov 2026"), not 2026-11-01.
  const moveInRaw = String(property.availableFrom || property.availability || "").trim();
  const moveInLabel = /^\d{4}-\d{2}-\d{2}/.test(moveInRaw) && !Number.isNaN(new Date(moveInRaw).getTime())
    ? new Date(moveInRaw).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })
    : moveInRaw;
  const builtUpLabel = property.builtUpArea
    ? `${property.builtUpArea}${property.areaUnit ? ` ${property.areaUnit}` : ""}`
    : "—";
  // "3rd floor of 10", "3rd floor", "Ground floor" — never "3 of — floors"
  // (and the ground floor, 0, is a floor rather than a missing one).
  const hasFloor = property.floorNumber !== null && property.floorNumber !== undefined && String(property.floorNumber).trim() !== "";
  const totalFloors = Number(property.totalFloors) || 0;
  const floorLabel = hasFloor
    ? `${floorName(property.floorNumber)}${totalFloors ? ` of ${totalFloors}` : ""}`
    : totalFloors ? `${totalFloors} floors in the building` : "";
  /**
   * Only what the listing actually says. Every field was printed regardless,
   * so a listing that had answered six of sixteen showed ten headers over an
   * em dash — which reads as missing data rather than as a field that doesn't
   * apply to this home.
   */
  const detailRows = [
    ["Security deposit", depositSidebar],
    ["Brokerage", dash(property.brokerage)],
    ["Maintenance", maintenanceSidebar],
    ["Built-up area", property.builtUpArea ? builtUpLabel : ""],
    ["Furnishing (type)", dash(property.furnishing)],
    ["Bathrooms", dash(property.bathrooms)],
    ["Balcony", dash(property.balcony)],
    ["Floor", floorLabel],
    ["Lease type", dash(property.leaseType)],
    ["Age of property", dash(property.ageOfProperty)],
    ["Parking", dash(property.parkingInfo) !== "—" ? property.parkingInfo : (property.parking?.join(", ") || "")],
    ["Gas pipeline", dash(property.gasPipeline)],
    ["Gated community", dash(property.gatedCommunity)],
    ["Source URL", property.sourceUrl || ""],
  ].filter(([, value]) => {
    const v = String(value ?? "").trim();
    return v && v !== "—" && v !== "0" && v !== "₹ 0";
  });

  const slotLabel = (iso) => {
    const d = new Date(iso);
    const day = d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
    const time = d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true });
    return { day, time };
  };

  const myBookingLabel = !myBooking
    ? ""
    : myBooking.slot_at
      ? `Your visit is scheduled for ${slotLabel(myBooking.slot_at).day} at ${slotLabel(myBooking.slot_at).time}.`
      : "Visit requested — the lister will confirm a time shortly.";
  // Compact form of the same fact, for the mobile sticky button's tighter width.
  const myBookingShortLabel = !myBooking
    ? ""
    : myBooking.slot_at
      ? `Visit: ${new Date(myBooking.slot_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}, ${slotLabel(myBooking.slot_at).time}`
      : "Visit requested";

  /**
   * A visit action succeeded — flash the confirmation inside the card for a
   * beat so the tap feels acknowledged, then hand off to the page: close this
   * modal and let it show its own toast over whatever's next, rather than
   * leaving the success message sitting here until someone taps away.
   */
  const finishVisitSuccess = (message) => {
    setVisitSuccess(message);
    setTimeout(() => {
      setVisitSuccess("");
      onVisitBooked?.(message, property);
      onClose?.();
    }, 900);
  };

  /**
   * Book one of the lister's published slots.
   *
   * Writes a visit_bookings row, which is the record everything else reads:
   * my_recent_activity() puts it in the lister's notification bell, and a
   * trigger files it into the CRM against this client. Nothing here has to
   * remember to notify anyone.
   */
  const confirmSlot = async () => {
    if (!chosenSlot || offMarket) return;
    // Signing in mid-flow shouldn't lose the slot they picked.
    // Named, because this arrives mid-booking: a bare "Login to your Account"
    // after tapping "Confirm visit" reads as an interruption rather than the
    // next step of the thing they just asked for.
    if (!user) { openLogin?.({
      title: "Sign in to confirm your visit",
      subtitle: "We'll hold this slot and send you the address and directions.",
    }); return; }
    setBooking(true);
    try {
      await bookIndividual(user.uid, propertyId, chosenSlot);
      const { day, time } = slotLabel(chosenSlot);
      finishVisitSuccess(`Visit booked for ${day} at ${time}`);
    } catch (err) {
      setVisitSuccess("");
      console.error("[visit] book slot", err);
      alert(bookingErrorMessage(err, "Could not book that slot — please try another."));
    } finally {
      setBooking(false);
    }
  };

  /**
   * For a listing with no published times: register the interest with no slot.
   * The lister is told someone wants to view and still needs to offer a time,
   * and the CRM shows it as a visit awaiting scheduling.
   */
  const bookNextAvailable = async () => {
    if (offMarket) return;
    if (!user) { openLogin?.({
      title: "Sign in to confirm your visit",
      subtitle: "We'll hold this slot and send you the address and directions.",
    }); return; }
    setBooking(true);
    try {
      await requestNextAvailableVisit(user.uid, propertyId);
      finishVisitSuccess("Visit requested — the lister will confirm a time shortly");
    } catch (err) {
      console.error("[visit] request next available", err);
      alert(bookingErrorMessage(err, "Could not send that request — please try again."));
    } finally {
      setBooking(false);
    }
  };

  const submitVisit = async (e) => {
    e.preventDefault();
    if (offMarket) {
      alert("This listing is no longer on the market.");
      return;
    }
    // Signing in mid-flow shouldn't lose the time they suggested.
    if (!user) { openLogin?.({
      title: "Sign in to confirm your visit",
      subtitle: "We'll hold this slot and send you the address and directions.",
    }); return; }
    setBooking(true);
    try {
      await requestNextAvailableVisit(user.uid, propertyId, visitForm.timeISO || null);
      finishVisitSuccess(`Visit requested for ${visitForm.time}`);
    } catch (err) {
      console.error("[visit] submit visit", err);
      alert(bookingErrorMessage(err, "Could not submit your request — please try again."));
    } finally {
      setBooking(false);
    }
  };

  const badgeStyles = {
    padding: "6px 12px",
    background: T.lineSoft,
    borderRadius: "8px",
    fontSize: "13px",
    fontWeight: 600,
    color: T.textDim,
    display: "flex",
    alignItems: "center",
    gap: "6px"
  };

  const activeMedia = images[activeMediaIndex] || images[0];
  const isActiveVideo = isVideoUrl(activeMedia);
  const goPrevMedia = () => photoTrack.goTo((activeMediaIndex - 1 + images.length) % images.length);
  const goNextMedia = () => photoTrack.goTo((activeMediaIndex + 1) % images.length);
  const hasPhotos = ordered.length > 0;

  const scrollTo = (id) => {
    const el = document.getElementById(id);
    if (!el) return;
    // scrollIntoView walks the real ancestor chain. offsetTop measures from the
    // nearest *positioned* ancestor, which isn't the scroll container, so the
    // old maths landed somewhere arbitrary — usually not moving at all, which
    // made Schedule Visit look broken.
    el.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  return (
    <AnimatePresence>
      <motion.div
        initial={inReview ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        style={{
          position: "fixed", top: 0, left: 0, right: 0,
          // The app's own bottom bar is fixed at z-index 190; stopping short of
          // it keeps that nav visible and working rather than covering it and
          // drawing a fake one. Measured rather than assumed — the swipe deck,
          // the curated shortlist and /property/:id have no bottom bar, and a
          // fixed 62px gap there was a strip of the page behind showing through
          // under the booking button.
          bottom: bottomInset
            ? `calc(${bottomInset}px + env(safe-area-inset-bottom, 0px))`
            : 0,
          zIndex: 99999, background: "rgba(4, 33, 29, 0.94)",
          display: "flex", justifyContent: "center", alignItems: "center", padding: inReview ? 0 : isMobile ? "8px" : "20px"
        }}
        onClick={inReview ? undefined : onClose}
      >
        <motion.div
          initial={inReview ? false : { y: 50, opacity: 0, scale: 0.98 }}
          animate={{ y: 0, opacity: 1, scale: 1 }}
          exit={{ y: 20, opacity: 0, scale: 0.98 }}
          transition={{ type: "spring", damping: 25, stiffness: 300 }}
          style={{
            background: T.cream, width: "100%", maxWidth: "1100px", height: inReview ? "100%" : isMobile ? "95vh" : "90vh",
            borderRadius: inReview ? 0 : isMobile ? "14px" : "16px", overflow: "hidden", display: "flex", flexDirection: "column",
            position: "relative", boxShadow: "0 25px 50px -12px rgba(0,0,0,0.5)"
          }}
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header — close sits in the row so it never covers Save / Share */}
          <div
            style={{
              padding: isMobile ? "12px 14px" : "16px 24px",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: "12px",
              flexWrap: "wrap",
              background: T.ink,
              borderBottom: `1px solid ${T.inkSoft}`,
              zIndex: 10,
            }}
          >
            <div style={{ display: "flex", gap: isMobile ? "10px" : "16px", alignItems: "center", minWidth: 0, flex: "1 1 auto" }}>
              <div
                onClick={inReview ? undefined : () => onClose()}
                style={{ cursor: inReview ? "default" : "pointer", display: "flex", alignItems: "center", flexShrink: 0 }}
              >
                <img
                  src={logoMint}
                  alt="MovEazy"
                  draggable={false}
                  style={{ height: isMobile ? "24px" : "30px", width: "auto", display: "block" }}
                />
              </div>
{!isMobile && (
              <div style={{ display: "flex", gap: isMobile ? "10px" : "16px", color: T.line, fontWeight: 600, fontSize: isMobile ? "12px" : "14px", flexWrap: "wrap", minWidth: 0 }}>
                <span onClick={() => scrollTo("overview")} style={{ cursor: "pointer", transition: "color 0.2s" }} onMouseEnter={(e) => e.target.style.color = T.mint} onMouseLeave={(e) => e.target.style.color = T.line}>Overview</span>
                {nearbyListings.length > 0 && typeof onSelectListing === "function" ? (
                  <span onClick={() => scrollTo("nearby-homes")} style={{ cursor: "pointer", transition: "color 0.2s" }} onMouseEnter={(e) => e.target.style.color = T.mint} onMouseLeave={(e) => e.target.style.color = T.line}>Nearby</span>
                ) : null}
                <span onClick={() => scrollTo("facts")} style={{ cursor: "pointer", transition: "color 0.2s" }} onMouseEnter={(e) => e.target.style.color = T.mint} onMouseLeave={(e) => e.target.style.color = T.line}>Facts & Features</span>
              </div>
              )}
            </div>
            <div style={{ display: "flex", gap: "8px", alignItems: "center", flexShrink: 0, marginLeft: "auto" }}>
              <button
                type="button"
                onClick={toggleSave}
                style={{ display: isMobile || inReview ? "none" : "block", background: "rgba(255,255,255,0.05)", border: `1px solid ${T.inkSoft}`, borderRadius: "8px", padding: "6px 12px", fontWeight: 600, fontSize: "13px", cursor: "pointer", color: isSaved ? T.teal : T.lineSoft, transition: "all 0.2s" }}
                onMouseEnter={(e) => {
                  if (!isSaved) {
                    e.currentTarget.style.background = "rgba(255,255,255,0.1)";
                    e.currentTarget.style.borderColor = T.textMute;
                  }
                }}
                onMouseLeave={(e) => {
                  if (!isSaved) {
                    e.currentTarget.style.background = "rgba(255,255,255,0.05)";
                    e.currentTarget.style.borderColor = T.textDim;
                  }
                }}
              >
                {isMobile ? (isSaved ? "♥" : "♡") : (isSaved ? "♥ Saved" : "♡ Save")}
              </button>
              <button type="button" onClick={handleShare} style={{ display: isMobile ? "none" : "block", background: "rgba(255,255,255,0.05)", border: `1px solid ${T.inkSoft}`, borderRadius: "8px", padding: "6px 12px", fontWeight: 600, fontSize: "13px", cursor: "pointer", color: T.lineSoft, transition: "all 0.2s" }} onMouseEnter={(e) => { e.currentTarget.style.background = "rgba(255,255,255,0.1)"; e.currentTarget.style.borderColor = T.textMute; }} onMouseLeave={(e) => { e.currentTarget.style.background = "rgba(255,255,255,0.05)"; e.currentTarget.style.borderColor = T.textDim; }}>
                {shareNote ? "✓ Link copied" : "↗ Share"}
              </button>
              {!inReview && (
              <button
                type="button"
                onClick={onClose}
                style={{
                  width: "36px",
                  height: "36px",
                  borderRadius: "999px",
                  border: `1px solid ${T.inkSoft}`,
                  background: "rgba(255,255,255,0.05)",
                  color: T.lineSoft,
                  fontWeight: 800,
                  fontSize: "18px",
                  lineHeight: 1,
                  cursor: "pointer",
                  flexShrink: 0,
                }}
                aria-label="Close property modal"
              >
                ×
              </button>
              )}
            </div>
          </div>

          {banner}

          {offMarket ? (
            <div
              role="status"
              style={{
                padding: "10px 16px",
                background: T.goldSoft,
                borderBottom: "1px solid #fcd34d",
                color: T.gold,
                fontSize: "13px",
                fontWeight: 600,
                textAlign: "center",
                lineHeight: 1.45,
              }}
            >
              This home is off market — new interest and tour requests are closed. (Same policy as major rental marketplaces: sellers withdraw; only MovEazy admin can permanently remove a listing.)
            </div>
          ) : null}

          <div ref={scrollRef} style={{ flex: 1, overflowY: "auto", display: "flex", flexDirection: "column", position: "relative" }}>
            {/* Gallery: column layout so dots + thumbnails sit above the title (no overlap) */}
            <div
              style={{
                flexShrink: 0,
                display: "flex",
                flexDirection: "column",
                gap: "10px",
                padding: "10px 10px 14px",
                background: T.cream,
                borderBottom: `1px solid ${T.line}`,
              }}
            >
              <div
                style={{
                  position: "relative",
                  width: "100%",
                  height: isMobile ? 240 : 380,
                  flexShrink: 0,
                  overflow: "hidden",
                  background: T.ink,
                  borderRadius: "14px",
                }}
              >
                <div className="mz-snap" {...photoTrack.trackProps} style={{ position: "absolute", inset: 0 }}>
                  {images.map((src, idx) => {
                    const video = isVideoUrl(src);
                    return (
                      <div
                        key={`${src}-${idx}`}
                        style={{ height: "100%", cursor: video || !hasPhotos ? "default" : "zoom-in" }}
                        onClick={video || !hasPhotos ? undefined : () => setViewerAt(idx)}
                      >
                        {/* The one showing and its neighbours; the rest load as they come near. */}
                        {Math.abs(idx - activeMediaIndex) <= 1 && (
                          <MediaElement src={src} alt={idx === 0 ? property.title : ""} firstImage={firstImageUrl} priority={idx === activeMediaIndex} style={{ width: "100%", height: "100%", objectFit: "contain" }} />
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Navigation lives on the photo, as the design has it — which
                    is also what lets the header shrink to just the logo. */}
                {isMobile && (
                  <>
                    {(!inReview || review.onBack) && (
                      <button
                        type="button"
                        aria-label={inReview ? "Previous flat" : "Back"}
                        onClick={() => (inReview ? review.onBack() : onClose())}
                        style={{ ...photoBtnStyle, left: "12px" }}
                      >
                        <ArrowLeft size={20} strokeWidth={2.2} />
                      </button>
                    )}
                    <div style={{ position: "absolute", top: "12px", right: "12px", zIndex: 3, display: "flex", gap: "8px" }}>
                      <button type="button" aria-label="Share" onClick={handleShare} style={{ ...photoBtnStyle, position: "static" }}>
                        <Share2 size={18} strokeWidth={2.2} />
                      </button>
                      {!inReview && (
                      <button
                        type="button"
                        aria-label={isSaved ? "Saved" : "Save"}
                        onClick={toggleSave}
                        style={{ ...photoBtnStyle, position: "static", color: isSaved ? T.coral : T.text }}
                      >
                        <Heart size={18} strokeWidth={2.2} fill={isSaved ? T.coral : "none"} />
                      </button>
                      )}
                    </div>
                  </>
                )}

                <div
                  style={{
                    position: "absolute", left: "12px", bottom: "12px", zIndex: 3, pointerEvents: "none",
                    display: "flex", alignItems: "center", gap: "6px",
                    background: "rgba(4,33,29,0.72)", color: "#fff",
                    borderRadius: "8px", padding: "5px 10px",
                    fontSize: "12px", fontWeight: 700,
                  }}
                >
                  <Images size={14} strokeWidth={2.2} />
                  {activeMediaIndex + 1} / {images.length}
                </div>

                {hasPhotos && !isActiveVideo && (
                  <button
                    type="button"
                    aria-label="See photos full screen"
                    onClick={() => setViewerAt(activeMediaIndex)}
                    style={{
                      position: "absolute", right: "12px", bottom: "12px", zIndex: 3,
                      width: "34px", height: "34px", borderRadius: "8px", border: "none",
                      background: "rgba(4,33,29,0.72)", color: "#fff", display: "grid", placeItems: "center", cursor: "pointer",
                    }}
                  >
                    <Maximize2 size={16} strokeWidth={2.2} />
                  </button>
                )}
                {isActiveVideo && (
                  <div style={{ position: "absolute", top: "10px", left: "10px", zIndex: 2, pointerEvents: "none", background: "rgba(4,33,29,0.78)", color: "white", fontSize: "11px", fontWeight: 700, borderRadius: "999px", padding: "5px 9px" }}>
                    VIDEO
                  </div>
                )}
                {images.length > 1 && (
                  <>
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); goPrevMedia(); }}
                      style={{ display: isMobile ? "none" : "block", position: "absolute", left: "10px", top: "50%", transform: "translateY(-50%)", width: "34px", height: "34px", borderRadius: "999px", border: `1px solid ${T.line}`, background: "rgba(255,255,255,0.92)", color: T.text, fontWeight: 700, zIndex: 10, cursor: "pointer", pointerEvents: "auto" }}
                      aria-label="Previous media"
                    >
                      {"<"}
                    </button>
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); goNextMedia(); }}
                      style={{ display: isMobile ? "none" : "block", position: "absolute", right: "10px", top: "50%", transform: "translateY(-50%)", width: "34px", height: "34px", borderRadius: "999px", border: `1px solid ${T.line}`, background: "rgba(255,255,255,0.92)", color: T.text, fontWeight: 700, zIndex: 10, cursor: "pointer", pointerEvents: "auto" }}
                      aria-label="Next media"
                    >
                      {">"}
                    </button>
                  </>
                )}
              </div>
              {images.length > 1 && (
                <div style={{ display: "flex", gap: "8px", overflowX: "auto", paddingBottom: "4px", WebkitOverflowScrolling: "touch" }}>
                  {images.map((src, idx) => {
                    const isVideoThumb = isVideoUrl(src);
                    return (
                      <button
                        key={`${src}-${idx}`}
                        type="button"
                        onClick={() => photoTrack.goTo(idx)}
                        style={{
                          border: idx === activeMediaIndex ? `2px solid ${T.teal}` : `1px solid ${T.line}`,
                          borderRadius: "10px",
                          padding: 0,
                          background: "white",
                          minWidth: "72px",
                          width: "72px",
                          height: "52px",
                          overflow: "hidden",
                          position: "relative",
                        }}
                        aria-label={`Select media ${idx + 1}`}
                      >
                        {isVideoThumb ? (
                          <video
                            src={src}
                            style={{ width: "100%", height: "100%", objectFit: "cover" }}
                            muted
                            preload="metadata"
                            onError={(e) => {
                              const btn = e.currentTarget.closest("button");
                              if (btn) btn.style.display = "none";
                            }}
                          />
                        ) : (
                          <ThumbImg
                            src={src}
                            alt=""
                            style={{ width: "100%", height: "100%", objectFit: "cover" }}
                            onBroken={(e) => {
                              // Both the thumbnail and the full photo failed —
                              // drop this tile. A missing thumbnail alone falls
                              // back to the full photo inside ThumbImg.
                              const btn = e.currentTarget.closest("button");
                              if (btn) btn.style.display = "none";
                            }}
                          />
                        )}
                        {isVideoThumb && (
                          <span style={{ position: "absolute", right: "4px", bottom: "4px", fontSize: "9px", color: "white", background: "rgba(0,0,0,0.7)", borderRadius: "999px", padding: "2px 5px", fontWeight: 700 }}>
                            VIDEO
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {viewerAt != null && (
              <Suspense fallback={null}>
                <PhotoViewer media={images} start={viewerAt} title={property.title} onClose={() => setViewerAt(null)} />
              </Suspense>
            )}

            {/* Content Area */}
            <div style={{ display: "flex", flexWrap: "wrap", padding: isMobile ? "14px" : "32px", gap: isMobile ? "18px" : "40px", maxWidth: "1000px", margin: "0 auto", width: "100%", boxSizing: "border-box" }}>
              
              {/* Left Column (Details) */}
              <div id="overview" style={{ flex: "1 1 500px", minWidth: 0 }}>
                {property.badge && (
                  <div style={{ background: T.coralSoft, color: T.teal, padding: "4px 8px", borderRadius: "4px", fontSize: "12px", fontWeight: 700, display: "inline-block", marginBottom: "12px" }}>
                    {property.badge.toUpperCase()}
                  </div>
                )}
                                <h1 style={{ fontSize: isMobile ? "22px" : "28px", margin: "0 0 8px", fontWeight: 800, color: T.text, lineHeight: 1.2 }}>{property.title}</h1>
                {postedAgo && (
                  <p style={{ margin: "0 0 8px", fontSize: "12.5px", color: T.textMute, fontWeight: 600 }}>
                    Posted {postedAgo}
                  </p>
                )}
                <p style={{ display: "flex", alignItems: "flex-start", gap: "7px", fontSize: "14.5px", color: T.textDim, margin: "0 0 16px", lineHeight: 1.45 }}>
                  <MapPin size={16} strokeWidth={2} style={{ flexShrink: 0, marginTop: "2px", color: T.textMute }} />
                  <span>{property.address || property.areas || "Location not provided"}</span>
                </p>
                {property.code && (
                  <p style={{ margin: "-8px 0 16px", fontSize: "12.5px", color: T.textMute, fontWeight: 700, letterSpacing: "0.04em" }}>
                    Property code: <span style={{ fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", color: T.textDim }}>{property.code}</span>
                  </p>
                )}

                {/* Rent and deposit are the pair every renter compares on. */}
                <div
                  style={{
                    display: "flex", alignItems: "stretch", gap: "18px",
                    margin: "0 0 18px", paddingBottom: "18px",
                    borderBottom: `1px solid ${T.line}`,
                  }}
                >
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: isMobile ? "22px" : "28px", fontWeight: 800, color: T.text, lineHeight: 1.1, whiteSpace: "nowrap" }}>{rentDisplay}</div>
                    <div style={{ fontSize: "13px", color: T.textMute, marginTop: "3px" }}>/ month</div>
                  </div>
                  <div style={{ width: "1px", background: T.line }} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: isMobile ? "22px" : "28px", fontWeight: 800, color: depositIsEstimate ? T.textDim : T.text, lineHeight: 1.1, whiteSpace: "nowrap" }}>
                      {depositSidebar}
                    </div>
                    <div style={{ fontSize: "13px", color: T.textMute, marginTop: "3px" }}>
                      deposit{depositIsEstimate ? " (est.)" : ""}
                    </div>
                  </div>
                </div>

                {/* The four facts that decide whether a listing is even worth
                    reading — configuration, availability and who it's for. */}
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: isMobile ? "1fr 1fr" : "repeat(4, minmax(0,1fr))",
                    gap: "16px 12px", marginBottom: "26px",
                  }}
                >
                  {[
                    [BedDouble, property.bhk || "Home", property.propertyType || "Apartment"],
                    [Users, property.preferredTenants?.length ? property.preferredTenants[0] : "Anyone", "welcome"],
                    [HomeIcon, property.furnishing || "Unfurnished", "furnishing"],
                    [CalendarDays, property.availableFrom
                      ? new Date(property.availableFrom).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })
                      : (property.availability || "Immediate"), "available from"],
                  ].map(([Icon, main, sub]) => (
                    <div key={sub} style={{ display: "flex", gap: "10px", alignItems: "flex-start", minWidth: 0 }}>
                      <Icon size={20} strokeWidth={1.9} style={{ flexShrink: 0, marginTop: "2px", color: T.text }} />
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: "14px", fontWeight: 700, color: T.text, lineHeight: 1.25 }}>{main}</div>
                        <div style={{ fontSize: "12.5px", color: T.textMute, lineHeight: 1.3 }}>{sub}</div>
                      </div>
                    </div>
                  ))}
                </div>

                <div style={{ display: isMobile ? "none" : "flex", gap: "12px", marginBottom: "24px", flexWrap: "wrap" }}>
                  <div style={badgeStyles}>🏢 {property.propertyType || property.type || "Apartment"}</div>
                  <div style={badgeStyles}>🛏️ {property.bhk || "2 BHK"}</div>
                  <div style={badgeStyles}>🛋️ {property.furnishing || "Semi"}</div>
                  <div style={badgeStyles}>🚗 {property.parking && property.parking.length > 0 ? property.parking.join(", ") : "Available"}</div>
                  <div style={badgeStyles}>👨‍👩‍👧‍👦 {property.preferredTenants && property.preferredTenants.length > 0 ? property.preferredTenants.join(", ") : "Anyone"}</div>
                  <div
                    style={{
                      ...badgeStyles,
                      border: "1px solid #bbf7d0",
                      background: T.mintSoft,
                      color: T.teal,
                    }}
                  >
                    📅 {property.availability || "Immediate"}
                  </div>
                  {listedByLabel && (
                    <div
                      style={{
                        ...badgeStyles,
                        border: "1px solid #fbcfc4",
                        background: T.goldSoft,
                        color: T.gold,
                      }}
                    >
                      🏷️ Listed by {listedByLabel}
                    </div>
                  )}
                </div>

                <div style={{ background: T.cream, padding: "24px", borderRadius: "12px", marginBottom: "32px", border: `1px solid ${T.line}` }}>
                  <h2 style={{ margin: "0 0 12px", fontSize: "18px", color: T.text }}>About this property</h2>
                  <p style={{ margin: 0, fontSize: "15px", color: T.textDim, lineHeight: "1.6", whiteSpace: "pre-wrap" }}>
                    {property.description || (inReview ? "The owner hasn't written a description yet." : "The owner hasn't written a description yet. Schedule a visit and we'll get you the details.")}
                  </p>
                </div>

                {nearbyListings.length > 0 && typeof onSelectListing === "function" ? (
                  <div id="nearby-homes" style={{ marginBottom: "32px" }}>
                    <h2 style={{ margin: "0 0 8px", fontSize: "18px", color: T.text }}>Nearby homes</h2>
                    <p style={{ margin: "0 0 14px", fontSize: "14px", color: T.textMute, lineHeight: 1.5 }}>
                      Other listings in this neighbourhood — tap a card to switch without closing the map.
                    </p>
                    <div style={{ display: "flex", gap: "12px", overflowX: "auto", paddingBottom: "6px", WebkitOverflowScrolling: "touch" }}>
                      {nearbyListings.map((n) => {
                        // A photo — a video as the first file would draw as a broken image.
                        const img = coverPhoto([n.image, ...(n.images ?? [])]);
                        const km = typeof n._distanceKm === "number" ? n._distanceKm.toFixed(1) : "?";
                        return (
                          <button
                            key={n.id}
                            type="button"
                            onClick={() => {
                              const { _distanceKm: _d, ...rest } = n;
                              onSelectListing(rest);
                            }}
                            style={{
                              flex: "0 0 auto",
                              width: "min(200px, 72vw)",
                              textAlign: "left",
                              border: `1px solid ${T.line}`,
                              borderRadius: "12px",
                              overflow: "hidden",
                              background: "white",
                              cursor: "pointer",
                              padding: 0,
                              boxShadow: "0 2px 10px rgba(15,23,42,0.06)",
                            }}
                          >
                            {img ? (
                              <ThumbImg src={img} alt="" style={{ width: "100%", height: "100px", objectFit: "cover", display: "block" }} />
                            ) : (
                              <div style={{ height: "100px", background: T.lineSoft }} />
                            )}
                            <div style={{ padding: "10px 12px 12px" }}>
                              <div style={{ fontSize: "11px", fontWeight: 700, color: T.textMute, marginBottom: "4px" }}>{km} km away</div>
                              <div style={{ fontSize: "14px", fontWeight: 700, color: T.text, lineHeight: 1.35 }}>{n.title}</div>
                              <div style={{ fontSize: "12px", color: T.textMute, marginTop: "4px", lineHeight: 1.35 }}>{n.address}</div>
                              <div style={{ fontSize: "13px", fontWeight: 800, color: T.teal, marginTop: "6px" }}>{n.price || `₹ ${n.monthlyRent}`}</div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : null}

                {/* "Facts, features & policies" used to sit here: eight tiles, of
                    which Listed By, Broker contact, Source and Coordinates were
                    either internal plumbing or a paragraph explaining that we
                    weren't showing a phone number. Only the move-in date was
                    something a renter came for, so only that is left. */}
                {moveInLabel && (
                  <div style={{ marginBottom: "32px" }}>
                    <div style={{ display: "inline-flex", alignItems: "baseline", gap: 10, background: T.lineSoft, padding: "12px 16px", borderRadius: "8px" }}>
                      <span style={{ fontSize: "12px", color: T.textMute }}>Move-in</span>
                      <span style={{ fontWeight: 600, color: T.text }}>{moveInLabel}</span>
                    </div>
                  </div>
                )}

                <div id="facts" style={{ marginBottom: "32px", background: T.cream, borderRadius: "12px", border: `1px solid ${T.line}`, overflow: "hidden" }}>
                  <div style={{ padding: "14px 16px", fontSize: "18px", fontWeight: 700, color: T.text, borderBottom: `1px solid ${T.line}` }}>
                    Listing specifications <span style={{ fontSize: "13px", fontWeight: 500, color: T.textMute }}>(from listing / broker)</span>
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr", gap: "0 20px", padding: "0 16px" }}>
                    {detailRows.map(([label, value], idx) => (
                      <div key={label} style={{ padding: "12px 0", borderBottom: idx < detailRows.length - 1 ? `1px solid ${T.line}` : "none" }}>
                        <div style={{ fontSize: "13px", color: T.textMute, marginBottom: "4px" }}>{label}</div>
                        <div style={{ fontSize: "15px", fontWeight: 600, color: T.text, wordBreak: "break-word" }}>
                          {label === "Source URL" && value !== "—" ? (
                            <a href={value} target="_blank" rel="noopener noreferrer" style={{ color: T.teal }}>
                              {value}
                            </a>
                          ) : (
                            value
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div style={{ marginBottom: "32px" }}>
                  <h2 style={{ margin: "0 0 12px", fontSize: "18px", color: T.text }}>Furnishings</h2>
                  {furnishings.length ? (
                    <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr 1fr" : "repeat(4, minmax(0,1fr))", gap: "10px" }}>
                      {furnishings.map((item) => (
                        <div key={item} style={{ background: "white", border: `1px solid ${T.line}`, borderRadius: "10px", padding: "10px 12px", fontSize: "13px", fontWeight: 600, color: T.textDim }}>
                          {item}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p style={{ margin: 0, fontSize: "14px", color: T.textMute }}>—</p>
                  )}
                </div>

                {Array.isArray(property.houseRules) && property.houseRules.length > 0 && (
                  <div style={{ marginBottom: "32px" }}>
                    <h2 style={{ margin: "0 0 12px", fontSize: "18px", color: T.text }}>House rules</h2>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                      {property.houseRules.map((rule) => (
                        <span
                          key={rule}
                          style={{
                            background: T.goldSoft, color: T.gold, padding: "8px 13px",
                            borderRadius: "999px", fontSize: "12.5px", fontWeight: 600,
                          }}
                        >
                          {rule}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                <div style={{ marginBottom: "32px" }}>
                  <h2 style={{ margin: "0 0 12px", fontSize: "18px", color: T.text }}>Amenities</h2>
                  {amenities.length ? (
                    <div style={{ display: "flex", flexWrap: "wrap", gap: "10px" }}>
                      {amenities.map((item) => (
                        <span key={item} style={{ background: T.lineSoft, color: T.textDim, padding: "8px 13px", borderRadius: "999px", fontSize: "12.5px", fontWeight: 600 }}>
                          {item}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p style={{ margin: 0, fontSize: "14px", color: T.textMute }}>—</p>
                  )}
                </div>
              </div>

              {/* Right Column (Sticky Action Card) */}
              {!inReview && (
              <div style={{ flex: "1 1 320px", position: "relative" }}>
                <div id="book" style={{ position: "sticky", top: "32px", background: T.card, padding: "24px", borderRadius: "16px", border: `1px solid ${T.line}`, boxShadow: "0 10px 25px -5px rgba(4,33,29,0.06)" }}>
                  <div style={{ fontSize: "26px", fontWeight: 800, color: T.teal, marginBottom: "4px" }}>
                    {rentDisplay}
                  </div>
                  <div style={{ fontSize: "13px", color: T.textMute, marginBottom: "20px" }}>Rent per month</div>

                  {maintenanceSidebar ? (
                    <div style={{ background: T.cream, border: `1px solid ${T.line}`, borderRadius: "10px", padding: "12px", marginBottom: "16px" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", fontSize: "12px", color: T.textDim }}>
                        <span>Maintenance</span><strong style={{ color: T.text }}>{maintenanceSidebar}</strong>
                      </div>
                    </div>
                  ) : null}

                  {visitRequest ? (
                    <div style={{ display: "flex", flexDirection: "column", gap: "10px", opacity: offMarket ? 0.6 : 1 }}>
                      <h3 style={{ margin: "0 0 2px", fontSize: "16px" }}>Schedule a Visit</h3>
                      <p style={{ margin: 0, fontSize: 13, color: T.textDim, lineHeight: 1.5 }}>{visitRequest.note}</p>
                      <button type="button" disabled={offMarket} onClick={() => visitRequest.onRequest(property)}
                        style={{ padding: "14px", borderRadius: "12px", border: "none", background: offMarket ? T.line : T.coral, color: "#fff",
                          fontSize: "15px", fontWeight: 700, cursor: offMarket ? "not-allowed" : "pointer",
                          display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}>
                        <CalendarCheck size={18} strokeWidth={2.1} /> {offMarket ? "Off market" : "Request a visit"}
                      </button>
                    </div>
                  ) : (
                    <form onSubmit={submitVisit} style={{ display: "flex", flexDirection: "column", gap: "12px", opacity: offMarket ? 0.6 : 1, pointerEvents: offMarket ? "none" : "auto" }}>
                      <h3 style={{ margin: "0 0 8px", fontSize: "16px" }}>Schedule a Visit</h3>
                      {visitSuccess ? (
                        <div style={{ background: T.mintSoft, color: T.teal, padding: "12px", borderRadius: "8px", fontWeight: 600, textAlign: "center", fontSize: "13px" }}>
                          {visitSuccess}
                        </div>
                      ) : myBookingLoading || slotsLoading ? (
                        <p style={{ margin: 0, fontSize: 13, color: T.textMute }}>Loading visit times…</p>
                      ) : myBooking ? (
                        <div style={{ display: "flex", alignItems: "center", gap: 8, background: T.mintSoft, color: T.teal, padding: "14px", borderRadius: "10px", fontWeight: 700, textAlign: "center", fontSize: "13.5px", lineHeight: 1.4, justifyContent: "center" }}>
                          <CalendarCheck size={17} strokeWidth={2.2} style={{ flexShrink: 0 }} />
                          {myBookingLabel}
                        </div>
                      ) : visitSlots.length > 0 ? (
                        <>
                          <p style={{ margin: "0 0 2px", fontSize: 13, color: T.textDim, lineHeight: 1.5 }}>
                            {openDay ? "Now pick a time:" : "Pick a day the lister has opened up:"}
                          </p>
                          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                            {visitDays.map((day) => {
                              const expanded = openDay === day.key;
                              const chosenHere = day.slots.some((sl) => sl.slot_at === chosenSlot);
                              return (
                                <div key={day.key}>
                                  <button
                                    type="button"
                                    aria-expanded={expanded}
                                    onClick={() => {
                                      // Collapsing a day drops a time chosen inside it —
                                      // leaving it selected but hidden is how someone
                                      // books a slot they can no longer see.
                                      if (expanded) { setOpenDay(""); if (chosenHere) setChosenSlot(""); }
                                      else setOpenDay(day.key);
                                    }}
                                    style={{
                                      width: "100%",
                                      display: "flex", alignItems: "center", justifyContent: "space-between",
                                      gap: 10, padding: "12px 14px", borderRadius: 10, cursor: "pointer",
                                      background: chosenHere ? T.mintSoft : "#fff",
                                      border: `1.5px solid ${expanded || chosenHere ? T.teal : T.line}`,
                                      color: T.text, textAlign: "left",
                                    }}
                                  >
                                    <span style={{ fontSize: 13.5, fontWeight: 700 }}>{dayLabel(day.key)}</span>
                                    <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                      <span style={{ fontSize: 13, fontWeight: chosenHere ? 800 : 600, color: chosenHere ? T.teal : T.textDim }}>
                                        {chosenHere
                                          ? timeOnly(chosenSlot)
                                          : `${day.slots.length} time${day.slots.length === 1 ? "" : "s"}`}
                                      </span>
                                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke={T.textMute} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"
                                        style={{ transform: expanded ? "rotate(180deg)" : "none", transition: "transform .15s" }} aria-hidden>
                                        <path d="M6 9l6 6 6-6" />
                                      </svg>
                                    </span>
                                  </button>

                                  {expanded && (
                                    <div style={{ display: "flex", flexWrap: "wrap", gap: 7, padding: "9px 2px 2px" }}>
                                      {day.slots.map((sl) => {
                                        const on = chosenSlot === sl.slot_at;
                                        return (
                                          <button
                                            key={sl.id}
                                            type="button"
                                            onClick={() => setChosenSlot(sl.slot_at)}
                                            style={{
                                              padding: "8px 13px", borderRadius: 999, cursor: "pointer",
                                              fontSize: 13, fontWeight: on ? 800 : 600,
                                              background: on ? T.teal : "#fff",
                                              color: on ? "#fff" : T.textDim,
                                              border: `1.5px solid ${on ? T.teal : T.line}`,
                                            }}
                                          >
                                            {timeOnly(sl.slot_at)}
                                          </button>
                                        );
                                      })}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                          <button
                            type="button"
                            onClick={confirmSlot}
                            disabled={!chosenSlot || booking}
                            style={{
                              width: "100%", padding: "12px", marginTop: "4px", borderRadius: "8px", border: "none", fontWeight: 700,
                              background: chosenSlot ? T.teal : T.line,
                              color: chosenSlot ? "white" : T.textMute,
                              cursor: chosenSlot && !booking ? "pointer" : "not-allowed",
                            }}
                          >
                            {booking ? "Booking…" : chosenSlot ? "Confirm visit" : openDay ? "Pick a time" : "Pick a day"}
                          </button>
                        </>
                      ) : (
                        <>
                          {/* No published slots. Rather than invent times nobody
                              agreed to, fall back to asking for one. */}
                          <p style={{ margin: "0 0 2px", fontSize: 13, color: T.textDim, lineHeight: 1.5 }}>
                            The lister hasn&apos;t published visit times for this home yet.
                          </p>
                          <button
                            type="button"
                            onClick={bookNextAvailable}
                            disabled={booking}
                            style={{
                              width: "100%", padding: "14px", borderRadius: 10, border: "none",
                              background: T.teal, color: "#fff", fontSize: 15, fontWeight: 700,
                              cursor: booking ? "not-allowed" : "pointer",
                            }}
                          >
                            {booking ? "Sending…" : "Book the next available slot"}
                          </button>
                          <p style={{ margin: "2px 0 0", fontSize: 12, color: T.textMute, lineHeight: 1.45 }}>
                            We&apos;ll ask them to open a time and confirm it with you. Or suggest one yourself:
                          </p>
                          <SuggestDateTime
                            tokens={T}
                            value={visitForm.time}
                            onChange={(time, timeISO) => setVisitForm({ ...visitForm, time, timeISO })}
                          />
                          <button
                            type="submit"
                            disabled={!visitForm.time}
                            style={{
                              width: "100%", padding: "12px", marginTop: "4px", borderRadius: "8px", border: "none", fontWeight: 700,
                              background: visitForm.time ? T.teal : T.line,
                              color: visitForm.time ? "white" : T.textMute,
                              cursor: visitForm.time ? "pointer" : "not-allowed",
                            }}
                          >
                            {visitForm.time ? "Request" : "Pick a time"}
                          </button>
                        </>
                      )}
                    </form>
                  )}

                  {partnerFlat && !visitRequest && !offMarket && (
                    <button type="button" onClick={askCallback} disabled={callbackAsked}
                      style={{ marginTop: 12, width: "100%", padding: "13px", borderRadius: 10, cursor: callbackAsked ? "default" : "pointer",
                        border: `1.5px solid ${T.teal}`, background: callbackAsked ? T.mintSoft : "#fff", color: T.teal, fontSize: 14.5, fontWeight: 700 }}>
                      {callbackAsked ? "Done — the broker will call you shortly" : "Ask the broker to call me"}
                    </button>
                  )}

                  {showBrokerDirectLine && brokerCallLine ? (
                    <div style={{ display: "flex", flexDirection: "column", gap: "12px", marginTop: "12px" }}>
                      <a
                        href={`tel:${brokerCallLine.replace(/\s/g, "")}`}
                        style={{
                          display: "block",
                          textAlign: "center",
                          width: "100%",
                          padding: "14px",
                          background: T.cream,
                          color: T.text,
                          border: `1px solid ${T.line}`,
                          borderRadius: "8px",
                          fontSize: "15px",
                          fontWeight: 700,
                          cursor: "pointer",
                          textDecoration: "none",
                          boxSizing: "border-box",
                        }}
                      >
                        Call broker: {brokerCallLine}
                      </a>
                      <a
                        href={brokerWhatsAppUrl || "#"}
                        target="_blank"
                        rel="noreferrer"
                        onClick={(e) => {
                          if (!brokerWhatsAppUrl) {
                            e.preventDefault();
                            return;
                          }
                          void logBrokerWhatsAppContact({
                            user,
                            property,
                            privatePhone: resolvedBrokerPhone,
                            source: "property_modal_direct_line",
                          });
                        }}
                        style={{
                          display: "block",
                          textAlign: "center",
                          width: "100%",
                          padding: "14px",
                          background: T.mintSoft,
                          color: T.teal,
                          border: "1px solid #86efac",
                          borderRadius: "8px",
                          fontSize: "15px",
                          fontWeight: 700,
                          cursor: "pointer",
                          textDecoration: "none",
                          boxSizing: "border-box",
                        }}
                      >
                        WhatsApp broker
                      </a>
                    </div>
                  ) : null}
                </div>
              </div>
              )}

            </div>

            {/* On a phone the action card sits far below the photos and the
                description, so the two things a renter actually does are pinned
                to the bottom instead — matching the app's own bottom bar. */}
            {isMobile && !inReview && (
              <div
                style={{
                  position: "sticky", bottom: 0, zIndex: 20,
                  display: "flex", alignItems: "center", gap: "10px",
                  padding: "10px 14px calc(10px + env(safe-area-inset-bottom))",
                  background: T.card, borderTop: `1px solid ${T.line}`,
                  boxShadow: "0 -6px 20px rgba(4,33,29,0.08)",
                }}
              >
                <button
                  type="button"
                  disabled={offMarket}
                  onClick={() => { if (offMarket) return; if (visitRequest) visitRequest.onRequest(property); else scrollTo("book"); }}
                  style={{
                    flex: 1, padding: "15px", borderRadius: "12px", border: "none",
                    display: "flex", alignItems: "center", justifyContent: "center", gap: "10px",
                    background: offMarket ? T.line : myBooking ? T.teal : T.coral, color: "#fff",
                    fontSize: "16px", fontWeight: 700,
                    cursor: offMarket ? "not-allowed" : "pointer",
                  }}
                >
                  <CalendarCheck size={19} strokeWidth={2.1} />
                  {offMarket ? "Off market" : myBooking ? myBookingShortLabel : "Schedule Visit"}
                </button>
              </div>
            )}
          </div>

          {inReview && (
            <div style={{
              flexShrink: 0, background: T.card, borderTop: `1px solid ${T.line}`, boxShadow: "0 -6px 20px rgba(4,33,29,0.08)",
              padding: "10px 14px calc(10px + env(safe-area-inset-bottom))",
            }}>
              <div style={{ display: "flex", gap: 10, maxWidth: 560, margin: "0 auto" }}>
                {review.onAnswer ? (
                  <>
                    <button type="button" aria-pressed={review.answer === "disliked"} onClick={() => answerReady && review.onAnswer("dislike")}
                      style={{ ...reviewBtn, background: review.answer === "disliked" ? T.coralSoft : "#fff", color: T.coral, border: `1.5px solid ${T.coral}` }}>
                      <ThumbsDown size={19} strokeWidth={2.2} /> Not for me
                    </button>
                    <button type="button" aria-pressed={review.answer === "liked"} onClick={() => answerReady && review.onAnswer("like")}
                      style={{ ...reviewBtn, background: T.teal, color: "#fff", border: `1.5px solid ${T.teal}` }}>
                      <Heart size={19} strokeWidth={2.2} fill={review.answer === "liked" ? "#fff" : "none"} /> Like
                    </button>
                  </>
                ) : (
                  <button type="button" onClick={() => onClose()} style={{ ...reviewBtn, background: T.ink, color: "#fff", border: "none" }}>
                    {review.closeLabel || "Back"}
                  </button>
                )}
              </div>
            </div>
          )}
          {shareNote && (
            <div role="status" style={{
              position: "absolute", left: "50%", bottom: 92, transform: "translateX(-50%)", zIndex: 30, pointerEvents: "none",
              background: T.ink, color: T.mint, borderRadius: 999, padding: "11px 18px", fontSize: 13.5, fontWeight: 700, whiteSpace: "nowrap",
              boxShadow: "0 10px 30px rgba(4,33,29,.35)",
            }}>
              {shareNote}
            </div>
          )}
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}
