/**
 * Shared site chrome for the movEAZY design system — the fixed top bar, the
 * mobile hamburger sheet and the mobile bottom action bar.
 *
 * Every page renders this so the navigation is identical site-wide. It carries
 * its own <style> block and scroll listener, so a page only has to drop it in.
 *
 * @param {"home"|"how"|"guide"|"about"|"register-broker"|"my-properties"|"superadmin"|""} active — link to highlight
 * @param {boolean} transparentAtTop — true only on the dark hero home page, where
 *   the bar starts see-through and fades in a background as you scroll. Every
 *   other page keeps the solid bar so the light-background pages stay readable.
 * @param {() => void} [onFindFlat] — page-supplied "find a flat" handler. Home
 *   passes its own (preferences check → recommendations or the choice modal);
 *   elsewhere it opens /find, the five ways to find a flat.
 * @param {() => void} [onGetAgent] — page-supplied "open the AI preferences
 *   chat" handler; pages holding their own <AIBroker/> pass it so the chat opens
 *   in place. Without one we deep-link to home's `?find=1`, which opens it there.
 */
import { useState, useEffect, useRef } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { useLoginModal } from "../../context/LoginModalContext";
import { useVisitCart } from "../../context/VisitCartContext";
import { countMyInventory, hasOwnerListing, fetchMyInventory } from "../../lib/inventory";
import { hasAnyOpenSlot } from "../../lib/visits";
import { isSuperAdminEmail } from "../../lib/adminAccess";
import { fetchRecentActivity } from "../../lib/ownerDashboard";
import logoMint from "../../assets/logo/moveazy-logo-mint-dark.png";
import { CitySwitch } from "../city/CityPicker";

const OWNERS_URL = "https://owners.moveazy.co.in/";

const LINK_BASE = {
  color: "#CBD9D5", fontWeight: 600, fontSize: "clamp(12px,1vw,14px)",
  padding: "10px clamp(6px,.75vw,18px)", borderRadius: 100, whiteSpace: "nowrap", flex: "none",
};
const LINK_ACTIVE = {
  ...LINK_BASE, background: "#5EEAD4", color: "#04211D", fontWeight: 700,
  padding: "10px clamp(9px,1vw,20px)",
};

function FlatIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" width="23" height="23">
      <path d="M3.5 21V4.5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1V21" />
      <path d="M14.5 10h5a1 1 0 0 1 1 1v10" />
      <path d="M2 21h20" />
      <path d="M6.5 7.5h1.5M10 7.5h1.5M6.5 11.5h1.5M10 11.5h1.5M6.5 15.5h1.5M10 15.5h1.5" />
      <path d="M17 14h1M17 17.5h1" />
    </svg>
  );
}
function OwnerIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" width="23" height="23">
      <path d="M3.5 10.6 12 4l8.5 6.6" />
      <path d="M5.5 12.4V20a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1v-7.6" />
      <circle cx="12" cy="13.4" r="1.9" />
      <path d="M8.9 20a3.1 3.1 0 0 1 6.2 0" />
    </svg>
  );
}
function BrokerIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" width="23" height="23">
      <circle cx="12" cy="5.2" r="3.1" />
      <path d="M6 21v-1.3c0-2.3 1.9-4.1 4.3-4.5" />
      <path d="M18 21v-1.3c0-2.3-1.9-4.1-4.3-4.5" />
      <path d="M10.3 9.3 12 11.1l1.7-1.8" />
      <path d="M12 11.1 10.9 14.6 12 17.6l1.1-3z" />
    </svg>
  );
}
function HomeIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" width="23" height="23">
      <path d="M3.5 10.6 12 4l8.5 6.6V20a1 1 0 0 1-1 1h-13a1 1 0 0 1-1-1z" />
      <path d="M9.5 21v-6.5h5V21" />
    </svg>
  );
}
function ShortlistIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" width="23" height="23">
      <path d="M20.8 5.6a5.5 5.5 0 0 0-7.8 0L12 6.6l-1-1a5.5 5.5 0 0 0-7.8 7.8l1 1L12 22l7.8-7.6 1-1a5.5 5.5 0 0 0 0-7.8z" />
    </svg>
  );
}
function ScheduledIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" width="23" height="23">
      <rect x="3.5" y="4.5" width="17" height="16" rx="2.5" />
      <path d="M3.5 9.5h17M8 2.5v4M16 2.5v4" />
      <path d="M8.5 14.2l2.2 2.2 4.3-4.3" />
    </svg>
  );
}
function PropertiesIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" width="23" height="23">
      <path d="M4 21V9.5L12 4l8 5.5V21" />
      <path d="M9 21v-6h6v6" />
      <path d="M4 21h16" />
    </svg>
  );
}
function TenantIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" width="23" height="23">
      <circle cx="8.5" cy="7.5" r="3" />
      <path d="M2.5 20v-1.2c0-2.6 2.2-4.6 6-4.6s6 2 6 4.6V20" />
      <circle cx="17" cy="8.5" r="2.4" />
      <path d="M15.3 13.6c2.9.4 4.7 2.1 4.7 4.3V19" />
    </svg>
  );
}
function ServicesIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" width="23" height="23">
      <path d="M14.7 6.3a4 4 0 0 0-5.4 5.2L3.6 17.2a1.9 1.9 0 0 0 2.7 2.7l5.7-5.7a4 4 0 0 0 5.2-5.4l-2.5 2.5-2.3-.4-.4-2.3z" />
    </svg>
  );
}
function BellIcon() {
  return (
    <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M6 9a6 6 0 1 1 12 0c0 4 1.5 5.5 1.5 5.5H4.5S6 13 6 9z" />
      <path d="M10 19a2 2 0 0 0 4 0" />
    </svg>
  );
}
function activityIcon(type) {
  if (type === "like") return "♥";
  if (type === "visit_booking") return "✓";
  return "◷"; // visit_request — asked to join the next open visit, no slot picked yet
}
function activityLabel(type) {
  if (type === "like") return "shortlisted";
  if (type === "visit_booking") return "booked a visit for";
  return "asked about a visit for";
}
/** Compact "Xm/h/d ago" — good enough for a notification list, no library needed. */
function timeAgo(iso) {
  const ms = Date.now() - new Date(iso).getTime();
  const min = Math.floor(ms / 60000);
  if (min < 1) return "just now";
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const day = Math.floor(hr / 24);
  return `${day}d ago`;
}
const NOTIF_SEEN_KEY = (uid) => `moveazy_notif_seen_${uid}`;

export default function MovEazyNav({ active = "", transparentAtTop = false, onFindFlat, onGetAgent }) {
  const { user, logout, loading: authLoading } = useAuth();
  const { openLogin } = useLoginModal();
  const { count: cartCount } = useVisitCart();
  const navigate = useNavigate();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const navRef = useRef(null);
  const [navH, setNavH] = useState(72);
  const [hasProperties, setHasProperties] = useState(false);
  const [isOwner, setIsOwner] = useState(false);
  const [needsVisitTiming, setNeedsVisitTiming] = useState(false);
  const [acctOpen, setAcctOpen] = useState(false);
  const acctRef = useRef(null);
  const [activity, setActivity] = useState([]);
  const [notifOpen, setNotifOpen] = useState(false);
  const [lastSeen, setLastSeen] = useState(null);
  const notifRef = useRef(null);

  // Close the sheet whenever the route changes.
  useEffect(() => { setMenuOpen(false); }, [location.pathname]);

  // Lock page scroll and allow Escape to dismiss while the sheet is open.
  useEffect(() => {
    if (!menuOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e) => e.key === "Escape" && setMenuOpen(false);
    window.addEventListener("keydown", onKey);
    return () => { document.body.style.overflow = prev; window.removeEventListener("keydown", onKey); };
  }, [menuOpen]);

  // Drives both the bar background and the scroll-progress strip.
  const [progress, setProgress] = useState(0);
  useEffect(() => {
    const onScroll = () => {
      const sy = window.scrollY;
      const total = document.documentElement.scrollHeight - window.innerHeight;
      setScrolled(sy > 40);
      setProgress(total > 0 ? Math.max(0, Math.min(1, sy / total)) * 100 : 0);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => { window.removeEventListener("scroll", onScroll); window.removeEventListener("resize", onScroll); };
  }, []);

  useEffect(() => {
    let alive = true;
    if (!user?.uid) { setHasProperties(false); return undefined; }
    countMyInventory(user.uid).then((n) => { if (alive) setHasProperties(n > 0); });
    return () => { alive = false; };
  }, [user]);

  // Someone who has posted at least one property specifically as an owner gets
  // the owner-focused bottom bar (Home / My Properties / Tenant Management /
  // Rent Management). This is the only thing that swaps the bar away from the
  // property-finder set, so a renter who happens to have listed a flat as a
  // tenant or broker keeps Shortlists and Scheduled Visits.
  useEffect(() => {
    let alive = true;
    if (!user?.uid) { setIsOwner(false); return undefined; }
    hasOwnerListing(user.uid).then((v) => { if (alive) setIsOwner(v); });
    return () => { alive = false; };
  }, [user]);

  // Nudge an owner who hasn't set visit timing on anything yet — checked
  // across every property they've posted (any role), not just owner-posted
  // ones, since the ask is really "you have listings nobody can book a visit
  // for", regardless of which role they posted under.
  useEffect(() => {
    let alive = true;
    if (!isOwner || !user?.uid) { setNeedsVisitTiming(false); return undefined; }
    (async () => {
      const rows = await fetchMyInventory(user.uid);
      const ids = rows.map((r) => r.property_id);
      const has = ids.length ? await hasAnyOpenSlot(ids) : false;
      if (alive) setNeedsVisitTiming(!has);
    })();
    return () => { alive = false; };
  }, [isOwner, user]);

  useEffect(() => {
    const el = navRef.current;
    if (!el) return;
    const measure = () => setNavH(el.getBoundingClientRect().height);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!acctOpen) return;
    const onDown = (e) => { if (acctRef.current && !acctRef.current.contains(e.target)) setAcctOpen(false); };
    const onKey = (e) => e.key === "Escape" && setAcctOpen(false);
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); window.removeEventListener("keydown", onKey); };
  }, [acctOpen]);

  // Notification bell — "fresh leads / visits to your properties", owner-only.
  // The seen checkpoint is a plain localStorage timestamp per user (this browser
  // only, matching the recurring-slot pattern elsewhere in this file) — no
  // server-side "read" state to keep in sync.
  useEffect(() => {
    if (!user?.uid) { setLastSeen(null); return; }
    try { setLastSeen(localStorage.getItem(NOTIF_SEEN_KEY(user.uid))); } catch { setLastSeen(null); }
  }, [user]);

  useEffect(() => {
    let alive = true;
    if (!isOwner || !user?.uid) { setActivity([]); return undefined; }
    const load = () => fetchRecentActivity({ days: 14 }).then((rows) => { if (alive) setActivity(rows); });
    load();
    const iv = window.setInterval(load, 90000); // light poll so the badge doesn't need a refresh to update
    return () => { alive = false; window.clearInterval(iv); };
  }, [isOwner, user]);

  useEffect(() => {
    if (!notifOpen) return;
    const onDown = (e) => { if (notifRef.current && !notifRef.current.contains(e.target)) setNotifOpen(false); };
    const onKey = (e) => e.key === "Escape" && setNotifOpen(false);
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); window.removeEventListener("keydown", onKey); };
  }, [notifOpen]);

  const unseenCount = lastSeen ? activity.filter((a) => a.occurred_at > lastSeen).length : activity.length;

  const toggleNotif = () => {
    setNotifOpen((o) => {
      const next = !o;
      if (next && user?.uid) {
        const now = new Date().toISOString();
        try { localStorage.setItem(NOTIF_SEEN_KEY(user.uid), now); } catch { /* best-effort */ }
        setLastSeen(now);
      }
      return next;
    });
  };

  // The owner app lives on its own subdomain; every "Register as an Owner" goes straight there.
  const registerOwner = () => { window.location.href = OWNERS_URL; };
  const listMyFlat = () => { if (authLoading) return; user ? navigate("/list-my-flat") : openLogin(() => navigate("/list-my-flat")); };
  const findFlat = () => { if (authLoading) return; onFindFlat ? onFindFlat() : navigate("/find"); };
  const getAgent = () => { if (authLoading) return; onGetAgent ? onGetAgent() : navigate("/?find=1"); };
  const closeThen = (fn) => () => { setMenuOpen(false); fn(); };

  // Solid whenever the page isn't a dark hero, or once the reader scrolls.
  const solid = !transparentAtTop || scrolled;

  return (
    <>
      <style>{`
        .mzn-nav-root a { text-decoration: none; }
        .mzn-nav-root button { font-family: inherit; cursor: pointer; }
        .mzn-nav-root button:focus-visible, .mzn-nav-root a:focus-visible { outline: 2px solid #5EEAD4; outline-offset: 3px; border-radius: 4px; }
        .mzn-nav-link:hover { color: #FFFFFF; background: rgba(255,255,255,.06); }
        .mzn-acct-menu {
          position: absolute; top: calc(100% + 8px); right: 0; z-index: 190; min-width: 210px;
          background: #062D27; border: 1px solid rgba(255,255,255,.10); border-radius: 14px;
          padding: 6px; box-shadow: 0 20px 48px rgba(0,0,0,.5);
          transform: translateY(-6px) scale(.97); opacity: 0; pointer-events: none;
          transform-origin: top right; transition: transform .18s cubic-bezier(.22,1,.36,1), opacity .15s ease;
        }
        .mzn-acct-menu.is-open { transform: translateY(0) scale(1); opacity: 1; pointer-events: auto; }
        .mzn-acct-item {
          display: block; width: 100%; text-align: left; padding: 10px 12px; border-radius: 9px;
          background: none; border: none; color: #CBD9D5; font-size: 13px; font-weight: 600;
        }
        .mzn-acct-item:hover { background: rgba(255,255,255,.07); color: #F1F6F4; }
        .mzn-acct-item-danger { color: #FCA5A5; }
        .mzn-acct-item-danger:hover { background: rgba(252,165,165,.10); color: #FCA5A5; }
        .mzn-acct-divider { height: 1px; background: rgba(255,255,255,.10); margin: 5px 6px; }
        .mzn-bell {
          position: relative; display: inline-flex; align-items: center; justify-content: center;
          width: 38px; height: 38px; border-radius: 50%; flex: none;
          border: 1px solid rgba(255,255,255,.20); background: rgba(255,255,255,.08); color: #F1F6F4;
        }
        .mzn-bell-badge {
          position: absolute; top: -3px; right: -3px; min-width: 16px; height: 16px; padding: 0 4px;
          border-radius: 100px; background: #DC2626; color: #fff; font-size: 10px; font-weight: 800;
          display: flex; align-items: center; justify-content: center; line-height: 1;
          border: 2px solid #04211D;
        }
        .mzn-notif-menu {
          position: absolute; top: calc(100% + 8px); right: 0; z-index: 190; width: 320px; max-width: 88vw;
          background: #062D27; border: 1px solid rgba(255,255,255,.10); border-radius: 14px;
          padding: 6px; box-shadow: 0 20px 48px rgba(0,0,0,.5); max-height: 70vh; overflow-y: auto;
          transform: translateY(-6px) scale(.97); opacity: 0; pointer-events: none;
          transform-origin: top right; transition: transform .18s cubic-bezier(.22,1,.36,1), opacity .15s ease;
        }
        .mzn-notif-menu.is-open { transform: translateY(0) scale(1); opacity: 1; pointer-events: auto; }
        .mzn-notif-title { padding: 8px 10px 6px; font-size: 11px; font-weight: 800; letter-spacing: .04em; text-transform: uppercase; color: #7FA69E; }
        .mzn-notif-empty { padding: 18px 12px; text-align: center; font-size: 13px; color: #7FA69E; }
        .mzn-notif-item { display: flex; align-items: flex-start; gap: 9px; padding: 9px 10px; border-radius: 10px; }
        .mzn-notif-item:hover { background: rgba(255,255,255,.06); }
        .mzn-notif-ico { flex: none; width: 26px; height: 26px; border-radius: 50%; background: rgba(94,234,212,.14); color: #5EEAD4; display: flex; align-items: center; justify-content: center; font-size: 13px; }
        .mzn-notif-text { font-size: 12.5px; color: #E5F1EE; line-height: 1.4; }
        .mzn-notif-text b { color: #F1F6F4; }
        .mzn-notif-time { font-size: 11px; color: #7FA69E; margin-top: 1px; }
        .mzn-badge-new { background: linear-gradient(135deg,#FFE1A6,#E8A33D 45%,#B9782A); box-shadow: 0 0 0 1px rgba(255,255,255,.35) inset, 0 1px 4px rgba(232,163,61,.5); color: #1B1204; font-size: 8px; font-weight: 800; letter-spacing: .02em; padding: 1.5px 6px; border-radius: 100px; line-height: 1.6; align-self: flex-start; margin-top: -4px; }
        .mzn-burger { display: none; align-items: center; justify-content: center; width: 44px; height: 44px; border: none; background: rgba(255,255,255,.08); border-radius: 50%; color: #F1F6F4; flex: none; }
        .mzn-burger svg { display: block; }
        .mzn-sheet, .mzn-backdrop, .mzn-bottombar, .mzn-visit-nudge { display: none; }

        @media (max-width: 900px) {
          .mzn-nav { padding: 12px 14px !important; gap: 10px !important; }
          /* The horizontally-scrolling pill can't fit on a phone — it collapses
             into the hamburger sheet instead. */
          .mzn-nav-links, .mzn-nav-cta, .mzn-nav-account { display: none !important; }
          .mzn-burger { display: inline-flex; margin-left: auto; }

          .mzn-backdrop {
            display: block; position: fixed; inset: 0; z-index: 170;
            background: rgba(2,16,14,.5); opacity: 0; pointer-events: none;
            transition: opacity .25s ease;
          }
          .mzn-backdrop.is-open { opacity: 1; pointer-events: auto; }
          .mzn-sheet {
            display: flex; flex-direction: column; gap: 4px;
            position: absolute; top: calc(100% + 6px); left: 14px; right: 14px; z-index: 185;
            background: #062D27; border: 1px solid rgba(255,255,255,.10);
            border-radius: 20px; padding: 10px;
            box-shadow: 0 24px 60px rgba(0,0,0,.55);
            transform: translateY(-10px) scale(.98); opacity: 0; pointer-events: none;
            transform-origin: top center;
            transition: transform .26s cubic-bezier(.22,1,.36,1), opacity .22s ease;
          }
          .mzn-sheet.is-open { transform: translateY(0) scale(1); opacity: 1; pointer-events: auto; }
          .mzn-nav-root .mzn-sheet-link {
            display: flex; align-items: center; gap: 8px; min-height: 48px; padding: 0 16px;
            border-radius: 12px; font-size: 15px; font-weight: 600; color: #CBD9D5;
            background: none; border: none; width: 100%; text-align: left;
          }
          .mzn-nav-root .mzn-sheet-link.is-active { background: #5EEAD4; color: #04211D; font-weight: 700; }
          .mzn-nav-root .mzn-sheet-link:active { background: rgba(255,255,255,.07); }
          .mzn-nav-root .mzn-sheet-link.is-active:active { background: #5EEAD4; }
          .mzn-sheet-link .mzn-badge-new { align-self: center; margin-top: 0; }
          .mzn-sheet-cta {
            display: flex; align-items: center; justify-content: center; gap: 6px;
            min-height: 48px; margin-top: 2px; border: none; border-radius: 100px;
            background: #5EEAD4; color: #04211D; font-size: 15px; font-weight: 700;
          }
          .mzn-sheet-divider { height: 1px; background: rgba(255,255,255,.10); margin: 6px 4px; }
          .mzn-sheet-signin {
            display: flex; align-items: center; justify-content: center; gap: 7px;
            min-height: 48px; border-radius: 100px; border: 1px solid rgba(255,255,255,.22);
            background: transparent; color: #F1F6F4; font-size: 15px; font-weight: 600;
          }

          /* Fixed bottom action bar. env(safe-area-inset-bottom) keeps it clear
             of the iOS home indicator. */
          .mzn-bottombar {
            display: grid; grid-auto-flow: column; grid-auto-columns: 1fr;
            /* Above every page-level overlay: the map's list panel (1002), its
               Map/List toggle (1010) and its listing sheet (1200) all used to
               outrank this and cover the app's own navigation. */
            position: fixed; left: 0; right: 0; bottom: 0; z-index: 1300;
            background: rgba(4,33,29,.95);
            -webkit-backdrop-filter: blur(14px); backdrop-filter: blur(14px);
            border-top: 1px solid rgba(255,255,255,.10);
            padding: 8px 4px calc(8px + env(safe-area-inset-bottom, 0px));
          }
          .mzn-bottombar button {
            display: flex; flex-direction: column; align-items: center; justify-content: flex-start;
            gap: 5px; padding: 6px 2px; background: none; border: none;
            color: #CBD9D5; font-size: 11px; font-weight: 700; line-height: 1.2;
            text-align: center; letter-spacing: -.01em;
          }
          .mzn-bottombar button:active { color: #5EEAD4; }
          .mzn-bottombar svg { flex: none; }
          .mzn-bb-icon { position: relative; display: inline-flex; }
          .mzn-bb-badge {
            position: absolute; top: -7px; left: 50%; transform: translateX(-30%);
            background: linear-gradient(135deg,#FFE1A6,#E8A33D 45%,#B9782A);
            color: #1B1204; font-size: 8px; font-weight: 800; letter-spacing: -.02em;
            line-height: 1; padding: 3px 5px; border-radius: 100px; white-space: nowrap;
            box-shadow: 0 0 0 1.5px rgba(4,33,29,.95);
          }

          /* Stacked directly above the bottom bar (same 70px the body clears
             below), full-width, impossible-to-miss red strip. */
          .mzn-visit-nudge {
            display: block; width: 100%;
            position: fixed; left: 0; right: 0; bottom: 70px; z-index: 1299;
            background: #DC2626; color: #fff; border: none;
            font-size: 13px; font-weight: 800; letter-spacing: -.01em;
            padding: 12px 16px; text-align: center; cursor: pointer;
          }
          .mzn-visit-nudge:active { background: #B91C1C; }

          /* Every page must clear the fixed bottom bar. */
          body { padding-bottom: calc(70px + env(safe-area-inset-bottom, 0px)); }
        }
      `}</style>

      <div className="mzn-nav-root">
        <div style={{ position: "fixed", top: 0, left: 0, height: 3, width: `${progress}%`, background: "linear-gradient(90deg,#5EEAD4,#E8A33D)", zIndex: 200 }} />

        <nav
          ref={navRef}
          className="mzn-nav"
          style={{
            position: "fixed", top: 0, left: 0, width: "100%", zIndex: 180,
            display: "flex", alignItems: "center", justifyContent: "space-between",
            padding: solid ? "15px clamp(14px,3vw,50px)" : "24px clamp(14px,3vw,50px)",
            transition: "background .3s ease, padding .3s ease, border-color .3s ease",
            borderBottom: `1px solid ${solid ? "rgba(255,255,255,.08)" : "transparent"}`,
            background: solid ? "rgba(4,33,29,.86)" : "transparent",
            backdropFilter: solid ? "blur(14px)" : "none",
            WebkitBackdropFilter: solid ? "blur(14px)" : "none",
            gap: "clamp(6px,1.4vw,20px)",
          }}
        >
          <Link to="/" style={{ flex: "none", display: "flex", alignItems: "center" }} aria-label="movEAZY home">
            <img src={logoMint} alt="movEAZY" draggable={false} style={{ height: "clamp(26px,2.4vw,34px)", width: "auto", display: "block" }} />
          </Link>
          {/* Which city the flats are from (lib/cities.js): switch any time. */}
          <CitySwitch style={{ marginRight: "auto" }} />

          <div className="mzn-nav-links" style={{ display: "flex", alignItems: "center", gap: "clamp(1px,.2vw,6px)", background: "rgba(255,255,255,.06)", border: "1px solid rgba(255,255,255,.09)", borderRadius: 100, padding: 4, flex: "0 1 auto", minWidth: 0, maxWidth: 860, overflowX: "auto", scrollbarWidth: "none", justifyContent: "safe center", WebkitMaskImage: "linear-gradient(to right, transparent 0, black 14px, black calc(100% - 14px), transparent 100%)", maskImage: "linear-gradient(to right, transparent 0, black 14px, black calc(100% - 14px), transparent 100%)" }}>
            <Link to="/" className="mzn-nav-link" style={active === "home" ? LINK_ACTIVE : LINK_BASE}>Home</Link>
            <Link to="/how-it-works" className="mzn-nav-link" style={active === "how" ? LINK_ACTIVE : LINK_BASE}>How it Works</Link>
            <Link to="/rental-guide" className="mzn-nav-link" style={active === "guide" ? LINK_ACTIVE : LINK_BASE} title="Bangalore Rental Guide">Guide</Link>
            <Link to="/about" className="mzn-nav-link" style={active === "about" ? LINK_ACTIVE : LINK_BASE}>About Us</Link>
            {/* Redundant with the avatar dropdown's "Post my Existing Flat" once
               signed in, and the pill row is tight — only a logged-out visitor
               needs this as a top-level acquisition link. */}
            {!user && (
              <button type="button" className="mzn-nav-link" onClick={registerOwner} style={{ ...LINK_BASE, display: "flex", alignItems: "center", gap: 6, background: "none", border: "none" }}>
                Register as an Owner<span className="mzn-badge-new">new</span>
              </button>
            )}
            {/* Restores the old SiteHeader's behaviour: no point pitching "become
               a broker" to someone who already is one. */}
            {user?.role !== "broker" && (
              <Link to="/register-broker" className="mzn-nav-link" style={{ ...(active === "register-broker" ? LINK_ACTIVE : LINK_BASE), display: "flex", alignItems: "center", gap: 6 }}>
                Register as a Broker<span className="mzn-badge-new">new</span>
              </Link>
            )}
            {hasProperties && (
              <Link to="/my-properties" className="mzn-nav-link" style={active === "my-properties" ? LINK_ACTIVE : LINK_BASE}>My Properties</Link>
            )}
            {isSuperAdminEmail(user?.email) && (
              <Link to="/superadmin" className="mzn-nav-link" style={active === "superadmin" ? LINK_ACTIVE : LINK_BASE}>Superadmin</Link>
            )}
          </div>

          <div className="mzn-nav-account" style={{ display: "flex", alignItems: "center", gap: 10, flex: "none" }}>
            {cartCount > 0 && (
              <button type="button" onClick={() => navigate("/visits")} aria-label={`${cartCount} site visits`}
                style={{ position: "relative", display: "flex", alignItems: "center", gap: 7, background: "rgba(255,255,255,.08)", border: "1px solid rgba(255,255,255,.14)", color: "#F1F6F4", fontWeight: 700, fontSize: 13, padding: "10px 16px", borderRadius: 100, whiteSpace: "nowrap" }}>
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M3 3h2l.4 2M7 13h10l3-8H6.4M7 13 5.4 5M7 13l-2 4h12" /><circle cx="9" cy="20" r="1" /><circle cx="17" cy="20" r="1" />
                </svg>
                Site visits
                <span style={{ minWidth: 19, height: 19, padding: "0 5px", borderRadius: 100, background: "#5EEAD4", color: "#04211D", fontSize: 11, fontWeight: 800, display: "flex", alignItems: "center", justifyContent: "center" }}>{cartCount}</span>
              </button>
            )}
            <a href="#" className="mzn-nav-cta" onClick={(e) => { e.preventDefault(); findFlat(); }} style={{ display: "flex", alignItems: "center", gap: 6, background: "#5EEAD4", color: "#04211D", fontWeight: 700, fontSize: "clamp(12px,1.1vw,15px)", padding: "11px clamp(12px,1.6vw,22px)", borderRadius: 100, flex: "none", whiteSpace: "nowrap" }}>
              Start your move <span style={{ fontSize: 13 }}>&#8599;</span>
            </a>
            {authLoading ? (
              // Persisted session still restoring — a neutral placeholder here,
              // not "Sign In", so a signed-in visitor never sees (or can click)
              // a false logged-out state on page load.
              <div style={{ width: 38, height: 38, borderRadius: "50%", background: "rgba(255,255,255,.06)" }} aria-hidden />
            ) : user ? (
              <div ref={acctRef} style={{ position: "relative", flex: "none" }}>
                <button type="button" onClick={() => setAcctOpen((o) => !o)} aria-label="Account menu" aria-haspopup="menu" aria-expanded={acctOpen}
                  style={{ width: 38, height: 38, borderRadius: "50%", border: "1px solid rgba(255,255,255,.25)", background: "rgba(255,255,255,.10)", color: "#F1F6F4", fontWeight: 800, fontSize: 13, flex: "none" }}>
                  {(user.name || user.email || "?").trim().charAt(0).toUpperCase()}
                </button>
                <div className={`mzn-acct-menu ${acctOpen ? "is-open" : ""}`} role="menu">
                  <button type="button" role="menuitem" className="mzn-acct-item" onClick={() => { setAcctOpen(false); getAgent(); }}>View My Preferences</button>
                  <button type="button" role="menuitem" className="mzn-acct-item" onClick={() => { setAcctOpen(false); listMyFlat(); }}>Post my Existing Flat</button>
                  <button type="button" role="menuitem" className="mzn-acct-item" onClick={() => { setAcctOpen(false); navigate("/profile"); }}>My Profile</button>
                  <a href="/rent" role="menuitem" className="mzn-acct-item">Rent agreements</a>
                  <div className="mzn-acct-divider" />
                  <button type="button" role="menuitem" className="mzn-acct-item mzn-acct-item-danger" onClick={() => { setAcctOpen(false); logout(); }}>Sign Out</button>
                </div>
              </div>
            ) : (
              <button type="button" onClick={() => openLogin()}
                style={{ display: "flex", alignItems: "center", gap: 6, background: "transparent", border: "1px solid rgba(255,255,255,.22)", color: "#F1F6F4", fontWeight: 600, fontSize: "clamp(12px,1.05vw,14px)", padding: "10px clamp(12px,1.4vw,18px)", borderRadius: 100, whiteSpace: "nowrap" }}>
                Sign In
              </button>
            )}
          </div>

          {/* Notification bell — fresh leads/visits on the owner's own properties.
              Rendered outside .mzn-nav-account so it stays visible on mobile too,
              where that whole block collapses into the hamburger sheet. */}
          {isOwner && (
            <div ref={notifRef} style={{ position: "relative", flex: "none" }}>
              <button type="button" className="mzn-bell" onClick={toggleNotif} aria-label={`Notifications${unseenCount ? `, ${unseenCount} unseen` : ""}`} aria-haspopup="menu" aria-expanded={notifOpen}>
                <BellIcon />
                {unseenCount > 0 && <span className="mzn-bell-badge">{unseenCount > 9 ? "9+" : unseenCount}</span>}
              </button>
              <div className={`mzn-notif-menu ${notifOpen ? "is-open" : ""}`} role="menu">
                <p className="mzn-notif-title">Recent activity</p>
                {activity.length === 0 ? (
                  <p className="mzn-notif-empty">No fresh leads yet — likes and visit requests on your properties will show up here.</p>
                ) : (
                  activity.map((a, i) => (
                    <div key={`${a.property_id}-${a.occurred_at}-${i}`} className="mzn-notif-item">
                      <span className="mzn-notif-ico" aria-hidden>{activityIcon(a.event_type)}</span>
                      <div>
                        <p className="mzn-notif-text">Someone {activityLabel(a.event_type)} <b>{a.title || a.property_id}</b></p>
                        <p className="mzn-notif-time">{timeAgo(a.occurred_at)}</p>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* Mobile hamburger — desktop keeps the pill nav above. */}
          <button type="button" className="mzn-burger" aria-label={menuOpen ? "Close menu" : "Open menu"} aria-expanded={menuOpen} onClick={() => setMenuOpen((o) => !o)}>
            {menuOpen ? (
              <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
            ) : (
              <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
            )}
          </button>

          {/* Mobile slide-down menu — every nav destination plus sign-in at the end. */}
          <div className={`mzn-sheet ${menuOpen ? "is-open" : ""}`} role="menu">
            <Link to="/" className={`mzn-sheet-link ${active === "home" ? "is-active" : ""}`}>Home</Link>
            <Link to="/how-it-works" className={`mzn-sheet-link ${active === "how" ? "is-active" : ""}`}>How it Works</Link>
            <Link to="/rental-guide" className={`mzn-sheet-link ${active === "guide" ? "is-active" : ""}`}>Rental Guide</Link>
            <Link to="/about" className={`mzn-sheet-link ${active === "about" ? "is-active" : ""}`}>About Us</Link>
            <button type="button" className="mzn-sheet-link" onClick={closeThen(registerOwner)}>
              Register as an Owner<span className="mzn-badge-new">new</span>
            </button>
            <Link to="/register-broker" className={`mzn-sheet-link ${active === "register-broker" ? "is-active" : ""}`}>
              Register as a Broker<span className="mzn-badge-new">new</span>
            </Link>
            {hasProperties && (
              <Link to="/my-properties" className={`mzn-sheet-link ${active === "my-properties" ? "is-active" : ""}`}>My Properties</Link>
            )}
            {isSuperAdminEmail(user?.email) && (
              <Link to="/superadmin" className={`mzn-sheet-link ${active === "superadmin" ? "is-active" : ""}`}>Superadmin</Link>
            )}
            {cartCount > 0 && (
              <button type="button" className="mzn-sheet-link" onClick={closeThen(() => navigate("/visits"))}>Site visits ({cartCount})</button>
            )}
            <button type="button" className="mzn-sheet-cta" onClick={closeThen(findFlat)}>
              Start your move <span style={{ fontSize: 13 }}>&#8599;</span>
            </button>
            <div className="mzn-sheet-divider" />
            {authLoading ? null : user ? (
              <>
                <button type="button" className="mzn-sheet-link" onClick={closeThen(getAgent)}>Modify my Preferences</button>
                <button type="button" className="mzn-sheet-link" onClick={closeThen(() => navigate("/profile"))}>My Profile</button>
                <a href="/rent" className="mzn-sheet-link">Rent agreements</a>
                <button type="button" className="mzn-sheet-signin" onClick={closeThen(() => logout())}>Sign Out</button>
              </>
            ) : (
              <button type="button" className="mzn-sheet-signin" onClick={closeThen(() => openLogin())}>
                Sign In
                <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" /><path d="M10 17l5-5-5-5" /><path d="M15 12H3" />
                </svg>
              </button>
            )}
          </div>
        </nav>
        <div className={`mzn-backdrop ${menuOpen ? "is-open" : ""}`} onClick={() => setMenuOpen(false)} aria-hidden />

        {/* The bar is fixed, so it takes no flow space. The dark-hero home page
            deliberately sits underneath it; every other page needs a spacer or
            its first section would start beneath the bar. */}
        {!transparentAtTop && <div aria-hidden style={{ height: navH }} />}

        {/* Nudge: an owner with no visit timing set on anything yet can't be
            booked for a visit at all — stack this right above the bottom bar
            (nothing renders below a bottom:0 fixed bar) so it's impossible
            to miss on mobile. */}
        {isOwner && needsVisitTiming && (
          <button type="button" className="mzn-visit-nudge" onClick={() => navigate("/my-properties")}>
            Set your Flat Visit Timing
          </button>
        )}

        {/* Mobile bottom action bar. Owner tools are for owners only: someone
            who listed a property as an owner manages it here. Every other
            signed-in visitor is a property finder, so they get the finder set
            (find / shortlists / scheduled visits) whether or not they've saved
            a requirement yet. Signed-out visitors keep the three acquisition
            entry points — Shortlists and Visits both require an account, so
            surfacing them before sign-in would just bounce to the login page. */}
        <nav className="mzn-bottombar" aria-label="Primary actions">
          {isOwner ? (
            <>
              <button type="button" onClick={() => navigate("/")}><HomeIcon /><span>Home</span></button>
              {/* The owner app is where an owner's tools live now. */}
              <button type="button" onClick={() => navigate("/owners/properties")}><PropertiesIcon /><span>My Properties</span></button>
              <button type="button" onClick={() => navigate("/owners/tenants")}><TenantIcon /><span>Tenants</span></button>
              <button type="button" onClick={() => navigate("/owners/services")}><ServicesIcon /><span>Services</span></button>
            </>
          ) : user ? (
            <>
              <button type="button" onClick={() => navigate("/")}><HomeIcon /><span>Home</span></button>
              <button type="button" onClick={findFlat}><FlatIcon /><span>Find My Flat</span></button>
              <button type="button" onClick={() => navigate("/shortlists")}><ShortlistIcon /><span>View Shortlists</span></button>
              <button type="button" onClick={() => navigate("/visits?only=scheduled")}><ScheduledIcon /><span>Scheduled Visits</span></button>
              <button type="button" onClick={listMyFlat}>
                <span className="mzn-bb-icon">
                  <OwnerIcon />
                  <span className="mzn-bb-badge">&#8377;7,000</span>
                </span>
                <span>List my flat</span>
              </button>
            </>
          ) : (
            <>
              <button type="button" onClick={findFlat}><FlatIcon /><span>Find My Flat</span></button>
              <button type="button" onClick={registerOwner}><OwnerIcon /><span>Register as Owner</span></button>
              <button type="button" onClick={() => navigate("/register-broker")}><BrokerIcon /><span>Register as Broker</span></button>
            </>
          )}
        </nav>
      </div>
    </>
  );
}
