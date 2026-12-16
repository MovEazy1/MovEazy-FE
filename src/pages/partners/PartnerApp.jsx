/**
 * MovEazy Partners — the broker app.
 *
 * Served at partners.moveazy.co.in (root) and at moveazy.co.in/partners, from
 * the same bundle as the customer site. Inventory is the home screen; the +
 * creates a Property or a Lead; WhatsApp is always an external hand-off.
 *
 * The gate, in order:
 *   signed out            → the landing page; "Become Partner" takes the mobile
 *                           number first, then Google (lib/partnerSignup.js)
 *   no mobile on file     → the number from Become Partner is saved to the
 *                           account; otherwise the site-wide RequirePhoneModal asks
 *   not yet a partner     → registered automatically (partner_register)
 *   pending               → a holding screen, until the CRM approves
 *                           (auto-approve is on by default, so usually never)
 *   approved, or staff    → the app
 * An invite opened before sign-in is remembered and redeemed once the gate
 * clears, so "tap link → Google → number → you're in the group" is one flow.
 */
import { createContext, lazy, Suspense, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Navigate, Route, Routes, useLocation, useNavigate, useParams } from "react-router-dom";
import { Clock, MapPin, ShieldOff } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import {
  acceptInvite, fetchLeads, fetchMyGroups, fetchPartnerInventory, fetchPartnerMe, fetchSavedIds, friendlyError,
  hasPremium, pp, registerPartner, toggleSaved,
} from "../../lib/partners";
import { claimCrmListings, fetchPartnerStatus } from "../../lib/partnerPlans";
import { JoinPremiumBar, PremiumExplainer } from "./demoMode";
import { useUnreadCount } from "./PartnerInbox";
import { MOVEAZY_TEAM_WHATSAPP } from "../../config/contactChannels";
import { clearPendingSignup, forgetGroupInvite, pendingGroupInvite, pendingSignupPhone, stampPartnerSignup } from "../../lib/partnerSignup";
import { CreateSheet, Loading, PartnerStyles, ToastHost, WhatsAppIcon, toast } from "./partnerUi";
import { AddFab, BottomNav, CHROME_CSS, FAB_ON, MenuDrawer } from "./PartnerChrome";
import { PartnerCitiesContext } from "./partnerCities";
import { InstallHost } from "./InstallApp";
import { hasStoredSession } from "../../lib/supabase";
import { prefetchWhenIdle } from "../../lib/prefetch";
import { DAY_MS, readCache, writeCache } from "../../lib/localCache";
import TopProgress from "../../components/TopProgress";
import { loadAreas } from "../../lib/areas";
import { pokeDigest } from "../../lib/followUps";
import { CITIES } from "../../lib/cities";

// What the broker saw last time stays on the device for 30 days, so the app
// opens on it at once and refreshes underneath (lib/localCache.js).
const SAVED_FOR = 30 * DAY_MS;

// The signed-out landing page is the bulk of this file's weight, and a signed-in
// partner never sees it. Loaded on demand — and straight away when nobody is
// signed in on this device, so a visitor doesn't wait for it.
const loadPartnerLanding = () => import("./PartnerLanding");
const PartnerLanding = lazy(loadPartnerLanding);
if (typeof window !== "undefined" && !hasStoredSession()) loadPartnerLanding().catch(() => {});

const PartnerHome = lazy(() => import("./PartnerHome"));
// Society partners: onboard societies, my societies, their leads (society_partners.sql).
const Societies = lazy(() => import("./Societies"));
const SocietyOnboard = lazy(() => import("./SocietyOnboard"));
// A visit the MovEazy team gave this partner: meeting spot, live map, how it went (partner_live_visits.sql).
const PartnerLiveVisit = lazy(() => import("./PartnerLiveVisit"));
const PartnerVisitBubble = lazy(() => import("./PartnerVisitCards").then((m) => ({ default: m.PartnerVisitBubble })));
const InventoryHome = lazy(() => import("./InventoryHome"));
const PropertyDetail = lazy(() => import("./PropertyDetail"));
const PropertyContacts = lazy(() => import("./PropertyContacts"));
const AddProperty = lazy(() => import("./AddProperty"));
const EditProperty = lazy(() => import("./AddProperty").then((m) => ({ default: m.EditProperty })));
const EditSharing = lazy(() => import("./EditSharing"));
const LeadsList = lazy(() => import("./LeadsList"));
const LeadForm = lazy(() => import("./LeadForm"));

const Shortlist = lazy(() => import("./Shortlist"));
const GroupsList = lazy(() => import("./GroupsList"));
const GroupDetail = lazy(() => import("./GroupDetail"));
const MorePage = lazy(() => import("./MorePage"));
const PremiumPage = lazy(() => import("./PremiumPage"));
const MyQrPage = lazy(() => import("./MyQrPage"));
const SavedPage = lazy(() => import("./SavedPage"));
const JoinPage = lazy(() => import("./JoinPage"));
const PaymentReturn = lazy(() => import("./PremiumJourney").then((m) => ({ default: m.PaymentReturn })));
const WelcomePremium = lazy(() => import("./PremiumJourney").then((m) => ({ default: m.WelcomePremium })));
const ReferralsPage = lazy(() => import("./Wallet"));
const SalesFunnel = lazy(() => import("./SalesFunnel"));
const AiMatcher = lazy(() => import("./AiMatcher"));
const TenantPage = lazy(() => import("./TenantPage"));
const MyFlats = lazy(() => import("./MyFlats"));
const PerformancePage = lazy(() => import("./MyFlats").then((m) => ({ default: m.PerformancePage })));
const TrialPopups = lazy(() => import("./TrialPremium").then((m) => ({ default: m.TrialPopups })));
const Insights = lazy(() => import("./Insights"));
const BuildingLeads = lazy(() => import("./BuildingLeads"));
const InventoryRequests = lazy(() => import("./InventoryRequests"));
const NotificationsPage = lazy(() => import("./PartnerInbox").then((m) => ({ default: m.NotificationsPage })));
const CuratedListPage = lazy(() => import("./PartnerInbox").then((m) => ({ default: m.CuratedListPage })));

const PartnerContext = createContext(null);

/** An old /leads/:id link: that client's tenant page now (/leads/:id/matches: their shortlist). */
function LeadRedirect({ to = "tenants" }) {
  const { id } = useParams();
  return <Navigate to={pp(`/${to}/lead-${id}`)} replace />;
}
export const usePartner = () => useContext(PartnerContext);

export const INVITE_KEY = "mz_partner_invite";
const UI_KEY = "mz_partner_ui";

function readUi() {
  try {
    return JSON.parse(sessionStorage.getItem(UI_KEY) || "null") || {};
  } catch {
    return {};
  }
}

function Holding({ icon, title, children }) {
  return (
    <div className="pz-center">
      <div style={{ maxWidth: 380 }}>
        <div style={{ width: 64, height: 64, borderRadius: 999, background: "var(--gl)", color: "var(--g)", display: "grid",
          placeItems: "center", margin: "0 auto 16px" }}>{icon}</div>
        <h1 style={{ fontSize: 22, margin: "0 0 8px" }}>{title}</h1>
        <div style={{ color: "var(--dim)", fontSize: 15, lineHeight: 1.55 }}>{children}</div>
      </div>
    </div>
  );
}

function teamWa(text) {
  return `${MOVEAZY_TEAM_WHATSAPP}?text=${encodeURIComponent(text)}`;
}

/** Everything after the gate: shared data, nav, routes. */
// Screens where the sticky Join Premium button would be in the way.
const NO_BAR = /^\/(premium|welcome|referrals|add|leads\/new|leads\/[^/]+\/edit|property\/[^/]+\/(sharing|contacts|edit))/;

function PartnerWorkspace({ me, reloadMe }) {
  // The screens a broker opens next, fetched while the phone is idle.
  useEffect(() => prefetchWhenIdle([
    () => import("./InventoryHome"), () => import("./PropertyDetail"), () => import("./LeadsList"),
    () => import("./AddProperty"), () => import("./MorePage"),
  ]), []);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [status, setStatus] = useState(null);
  const [explaining, setExplaining] = useState(null);
  // No plan, not staff: the app runs on sample data and premium buttons explain themselves.
  // Staff can preview that with ?demo=1 (and turn it off with ?demo=0) — remembered on this device.
  const [previewDemo] = useState(() => {
    try {
      const q = new URLSearchParams(window.location.search).get("demo");
      if (q === "1" || q === "0") localStorage.setItem("mz_demo_preview", q);
      return localStorage.getItem("mz_demo_preview") === "1";
    } catch {
      return false;
    }
  });
  const demo = me?.staff ? previewDemo : !hasPremium(me);
  const explain = useCallback((what) => setExplaining(what), []);
  const unread = useUnreadCount(true);
  const reloadStatus = useCallback(async () => {
    try { setStatus(await fetchPartnerStatus()); } catch { /* keep what we had */ }
  }, []);
  const [inventory, setInventory] = useState(null);
  const [invError, setInvError] = useState("");
  const [groups, setGroups] = useState([]);
  const [leads, setLeads] = useState([]);
  const [saved, setSaved] = useState(() => new Set());
  const [plusOpen, setPlusOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const openMenu = useCallback(() => setMenuOpen(true), []);
  const closeMenu = useCallback(() => setMenuOpen(false), []);
  const [ui, setUiState] = useState(() => ({ source: "moveazy", q: "", filters: null, scrollY: 0, ...readUi() }));

  const setUi = useCallback((patch) => {
    setUiState((cur) => {
      const next = { ...cur, ...(typeof patch === "function" ? patch(cur) : patch) };
      try { sessionStorage.setItem(UI_KEY, JSON.stringify(next)); } catch { /* private tab */ }
      return next;
    });
  }, []);

  // Which lists have their fresh copy already — a saved copy never overwrites those.
  const fresh = useRef(new Set());
  const reloadInventory = useCallback(async () => {
    try {
      setInventory(await fetchPartnerInventory());
      fresh.current.add("inventory");
      setInvError("");
    } catch (e) {
      setInvError(friendlyError(e, "Could not load inventory."));
      setInventory((cur) => cur ?? []);
    }
  }, []);
  const reloadGroups = useCallback(async () => {
    try { setGroups(await fetchMyGroups()); fresh.current.add("groups"); } catch { /* keep what we had */ }
  }, []);
  const reloadLeads = useCallback(async () => {
    try { setLeads(await fetchLeads()); fresh.current.add("leads"); } catch { /* keep what we had */ }
  }, []);

  const { user } = useAuth();
  const uid = user?.uid;
  const [refreshing, setRefreshing] = useState(false);
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    let alive = true;
    readCache(uid, "partner:data", SAVED_FOR).then((d) => {
      if (!alive || !d || fresh.current.size >= 5) return;
      const f = fresh.current;
      if (!f.has("inventory")) setInventory(d.inventory ?? null);
      if (!f.has("groups")) setGroups(d.groups ?? []);
      if (!f.has("leads")) setLeads(d.leads ?? []);
      if (!f.has("status")) setStatus(d.status ?? null);
      if (!f.has("saved")) setSaved(new Set(d.saved ?? []));
      setRefreshing(true);
    });
    Promise.allSettled([
      reloadInventory(),
      // Anything the MovEazy team added for this broker since last time.
      claimCrmListings().then((n) => (n > 0 ? reloadInventory() : null)),
      reloadGroups(),
      reloadLeads(),
      reloadStatus().then(() => fresh.current.add("status")),
      fetchSavedIds().then((ids) => { setSaved(ids); fresh.current.add("saved"); }),
    ]).then(() => {
      if (!alive) return;
      setRefreshing(false);
      setSettled(true);
    });
    return () => { alive = false; };
  }, [uid, reloadInventory, reloadGroups, reloadLeads, reloadStatus]);

  // Keep the saved copy current with whatever the broker does, a moment after they do it.
  useEffect(() => {
    if (!settled || !uid || inventory == null) return undefined;
    const t = setTimeout(() => writeCache(uid, "partner:data", { inventory, groups, leads, status, saved: [...saved] }), 800);
    return () => clearTimeout(t);
  }, [settled, uid, inventory, groups, leads, status, saved]);

  // A plan just started: the congratulations page, once. Once per visit even
  // while the server still says it's due (the status in hand is from before
  // "seen" was saved, and viewing as a partner never saves it) — otherwise
  // "Start using" went home and was sent straight back here.
  const rel = pathname.slice(pp("/").replace(/\/$/, "").length) || "/";
  const congratsShown = useRef(false);
  useEffect(() => {
    if (!status?.congrats_due || congratsShown.current || rel.startsWith("/premium/return")) return;
    congratsShown.current = true;
    if (!rel.startsWith("/welcome")) navigate(pp("/welcome"));
  }, [status?.congrats_due, rel, navigate]);

  // An invite opened before sign-in (lib/partnerSignup.js keeps it 7 days, in any tab or MovEazy site) is redeemed here.
  const redeemed = useRef(false);
  useEffect(() => {
    if (redeemed.current) return;
    const token = pendingGroupInvite();
    if (!token) return;
    redeemed.current = true;
    (async () => {
      try {
        const gid = await acceptInvite(token);
        toast("You're in the group");
        await Promise.all([reloadGroups(), reloadInventory()]);
        navigate(pp(`/groups/${gid}`), { replace: true });
        forgetGroupInvite();
      } catch (e) {
        toast(friendlyError(e, "Could not join that group."), "error");
        // An expired or used link is dropped; a dropped connection tries again next time.
        if (e?.code) forgetGroupInvite();
      }
    })();
  }, [navigate, reloadGroups, reloadInventory]);

  const toggleSave = useCallback(async (propertyId) => {
    const on = !saved.has(propertyId);
    setSaved((s) => { const n = new Set(s); if (on) n.add(propertyId); else n.delete(propertyId); return n; });
    try {
      await toggleSaved(propertyId, on);
    } catch {
      setSaved((s) => { const n = new Set(s); if (on) n.delete(propertyId); else n.add(propertyId); return n; });
      toast("Could not save that", "error");
    }
  }, [saved]);

  const byId = useMemo(() => new Map((inventory ?? []).map((l) => [l.property_id, l])), [inventory]);

  const value = useMemo(() => ({
    me, reloadMe, inventory, invError, reloadInventory, byId, groups, reloadGroups, leads, setLeads, reloadLeads,
    saved, toggleSave, ui, setUi, status, reloadStatus, demo, explain, unread, openMenu,
  }), [me, reloadMe, inventory, invError, reloadInventory, byId, groups, reloadGroups, leads, reloadLeads, saved,
    toggleSave, ui, setUi, status, reloadStatus, demo, explain, unread, openMenu]);
  const showBar = demo && !NO_BAR.test(rel);

  // The areas list, so lead matching counts a wider area's flats (lib/areas.js).
  useEffect(() => { loadAreas(); }, []);
  // Their cities (partner_multi_city.sql), own first: a partner with more than one sees city tags.
  const citiesKey = (Array.isArray(me?.cities) && me.cities.length ? me.cities : [me?.city || me?.partner?.city || ""]).filter(Boolean).join("|");
  const partnerCities = useMemo(() => (citiesKey ? citiesKey.split("|") : []), [citiesKey]);
  // Today's 9:30 follow-up summary, if cron hasn't sent it yet (crm_follow_ups.sql).
  const partnerId = me?.partner?.user_id;
  useEffect(() => { if (partnerId && !demo) pokeDigest(); }, [partnerId, demo]);

  return (
    <PartnerContext.Provider value={value}>
    <PartnerCitiesContext.Provider value={partnerCities}>
      <TopProgress active={refreshing} color="#E4B659" />
      <div className="pz-col" style={showBar ? { paddingBottom: "calc(140px + env(safe-area-inset-bottom))" } : undefined}>
        <Suspense fallback={<Loading />}>
          <Routes>
            <Route index element={<PartnerHome />} />
            <Route path="inventory" element={<InventoryHome />} />
            <Route path="property/:id" element={<PropertyDetail />} />
            <Route path="property/:id/contacts" element={<PropertyContacts />} />
            <Route path="property/:id/sharing" element={<EditSharing />} />
            <Route path="add/property" element={<AddProperty />} />
            <Route path="property/:id/edit" element={<EditProperty />} />
            <Route path="leads" element={<LeadsList />} />
            <Route path="leads/new" element={<LeadForm />} />
            <Route path="leads/:id" element={<LeadRedirect />} />
            <Route path="tenants/:slug" element={<TenantPage />} />
            <Route path="my-flats" element={<MyFlats />} />
            <Route path="performance" element={<PerformancePage />} />
            <Route path="leads/:id/edit" element={<LeadForm />} />
            <Route path="leads/:id/matches" element={<LeadRedirect to="ai-matcher" />} />
            <Route path="groups" element={<GroupsList />} />
            <Route path="groups/:id" element={<GroupDetail />} />
            <Route path="more" element={<MorePage />} />
            <Route path="premium" element={<PremiumPage />} />
            <Route path="premium/return" element={<PaymentReturn />} />
            <Route path="welcome" element={<WelcomePremium />} />
            <Route path="referrals" element={<ReferralsPage />} />
            <Route path="notifications" element={<NotificationsPage />} />
            <Route path="requests" element={<InventoryRequests />} />
            <Route path="ai-matcher" element={<AiMatcher />} />
            <Route path="ai-matcher/:slug" element={<Shortlist />} />
            <Route path="insights" element={<Insights />} />
            <Route path="building-leads" element={<BuildingLeads />} />
            <Route path="societies" element={<Societies />} />
            <Route path="societies/leads" element={<Navigate to={pp("/societies?tab=leads")} replace />} />
            <Route path="societies/:id" element={<SocietyOnboard />} />
            <Route path="visits/:id" element={<PartnerLiveVisit />} />
            <Route path="curated/:id" element={<CuratedListPage />} />
            <Route path="qr" element={<MyQrPage />} />
            <Route path="saved" element={<SavedPage />} />
            <Route path="*" element={<Navigate to={pp("/")} replace />} />
          </Routes>
        </Suspense>
        {/* Posting a flat is one focused screen with its own Publish bar. */}
        <style>{CHROME_CSS}</style>
        {!rel.startsWith("/welcome") && !rel.startsWith("/add/") && <BottomNav />}
        {FAB_ON.test(rel) && <AddFab onClick={() => setPlusOpen(true)} raised={showBar} />}
        <MenuDrawer open={menuOpen} onClose={closeMenu} />
        <InstallHost />
        {!rel.startsWith("/welcome") && <Suspense fallback={null}><PartnerVisitBubble /></Suspense>}
        {showBar && <JoinPremiumBar />}
        {plusOpen && <CreateSheet onClose={() => setPlusOpen(false)} />}
        <PremiumExplainer what={explaining} onClose={() => setExplaining(null)} />
        {settled && status?.trial && <Suspense fallback={null}><TrialPopups trial={status.trial} onSeen={reloadStatus} /></Suspense>}
      </div>
    </PartnerCitiesContext.Provider>
    </PartnerContext.Provider>
  );
}

function Gate() {
  const { user, loading, updateUserProfile } = useAuth();
  const [me, setMe] = useState(null);
  const [state, setState] = useState("idle"); // idle | loading | need_phone | need_city | ready | error
  // The city a new partner works in, asked before signing up (multi_city.sql).
  const signupCity = useRef("");
  const [error, setError] = useState("");

  const hasPhone = Boolean(String(user?.phone || "").trim());
  const stamped = useRef(false);
  const applying = useRef(false);

  // Back from Google after "Become Partner": the number they gave is the account's.
  useEffect(() => {
    if (loading || !user?.uid) return;
    if (hasPhone) { clearPendingSignup(); return; }
    const phone = pendingSignupPhone();
    if (!phone || applying.current) return;
    applying.current = true;
    updateUserProfile(user.name || "", phone).then((r) => {
      if (r?.success) clearPendingSignup();
      else applying.current = false;
    });
  }, [loading, user?.uid, user?.name, hasPhone, updateUserProfile]);

  // Known on this device: open on the saved account straight away; load() below confirms it.
  useEffect(() => {
    if (!user?.uid) return undefined;
    let alive = true;
    readCache(user.uid, "partner:me", SAVED_FOR).then((m) => {
      if (!alive || !m?.partner) return;
      setMe((cur) => cur ?? m);
      setState((s) => (s === "idle" || s === "loading" ? "ready" : s));
    });
    return () => { alive = false; };
  }, [user?.uid]);

  const load = useCallback(async () => {
    setState((s) => (s === "ready" ? s : "loading"));
    try {
      let m = await fetchPartnerMe();
      if (!m?.partner) {
        if (!signupCity.current) { setState("need_city"); return; }
        await registerPartner({ name: user?.name, city: signupCity.current });
        m = await fetchPartnerMe();
      }
      if (!stamped.current) {
        stamped.current = true;
        // Bookkeeping only (where they came from): never worth a wait.
        stampPartnerSignup();
      }
      setMe(m);
      writeCache(user?.uid, "partner:me", m);
      setState("ready");
    } catch (e) {
      if (e?.code === "22023" && /mobile/i.test(e?.message || "")) {
        setState("need_phone");
        return;
      }
      setError(friendlyError(e, "Could not open the partner app."));
      setState("error");
    }
  }, [user?.name, user?.uid]);

  useEffect(() => {
    if (!loading && user?.uid && hasPhone) load();
  }, [loading, user?.uid, hasPhone, load]);

  if (loading) return <Loading label="Opening MovEazy Partners…" />;
  // Signed-out visitors get the landing page; its sign-up returns here.
  if (!user) return <Suspense fallback={<Loading />}><PartnerLanding /></Suspense>;
  if (!hasPhone || state === "need_phone") {
    // RequirePhoneModal (mounted app-wide) is open over this.
    return <Holding icon={<Clock size={28} />} title="Verify your mobile number">One step left — add the number clients and brokers reach you on.</Holding>;
  }
  if (state === "error") {
    return (
      <Holding icon={<ShieldOff size={28} />} title="Something went wrong">
        {error}
        <div style={{ marginTop: 16 }}><button type="button" className="pz-btn pz-btn--primary" onClick={load}>Try again</button></div>
      </Holding>
    );
  }
  if (state === "need_city") {
    return (
      <Holding icon={<MapPin size={28} />} title="Which city do you work in?">
        You'll get tenants and flats of this city. It can't be changed later from the app.
        <div style={{ marginTop: 16, display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 8 }}>
          {CITIES.map((c) => (
            <button key={c.name} type="button" className="pz-btn" onClick={() => { signupCity.current = c.name; load(); }}>{c.label}</button>
          ))}
        </div>
      </Holding>
    );
  }
  if (state !== "ready" || !me) return <Loading label="Opening MovEazy Partners…" />;

  const status = me.partner?.status;
  if (!me.staff && status === "suspended") {
    return (
      <Holding icon={<ShieldOff size={28} />} title="Access paused">
        Your partner access has been paused. Message the MovEazy team if you think this is a mistake.
        <div style={{ marginTop: 16 }}>
          <a className="pz-btn pz-btn--primary" href={teamWa(`Hi, my MovEazy Partners access (${user.email}) is paused. Can you help?`)}
            target="_blank" rel="noreferrer"><WhatsAppIcon /> Message MovEazy</a>
        </div>
      </Holding>
    );
  }
  if (!me.staff && status !== "approved") {
    return (
      <Holding icon={<Clock size={28} />} title="Your access is pending">
        Thanks, {me.partner?.name?.split(" ")[0] || "there"} — the MovEazy team is reviewing your partner account.
        You'll get access as soon as it's approved.
        <div style={{ marginTop: 16, display: "flex", gap: 8, justifyContent: "center", flexWrap: "wrap" }}>
          <button type="button" className="pz-btn" onClick={load}>Check again</button>
          <a className="pz-btn pz-btn--primary" href={teamWa(`Hi, I've signed up for MovEazy Partners (${user.email}). Please approve my access.`)}
            target="_blank" rel="noreferrer"><WhatsAppIcon /> Message MovEazy</a>
        </div>
      </Holding>
    );
  }
  return <PartnerWorkspace me={me} reloadMe={load} />;
}

export default function PartnerApp() {
  return (
    <div className="pz">
      <PartnerStyles />
      <Suspense fallback={<Loading />}>
        <Routes>
          {/* The join page renders before the gate so a signed-out invitee sees who invited them. */}
          <Route path="join/:token" element={<JoinGate />} />
          {/* Internal: the broker sales funnel, for MovEazy staff. */}
          <Route path="sales-funnel/*" element={<SalesFunnel />} />
          <Route path="*" element={<Gate />} />
        </Routes>
      </Suspense>
      <ToastHost />
    </div>
  );
}

/** Remembers the token, then hands over to the gate (which redeems it). */
function JoinGate() {
  const { user, loading } = useAuth();
  if (loading) return <Loading />;
  if (!user) return <div className="pz-col"><JoinPage /></div>;
  return <JoinPage redirectWhenReady />;
}
