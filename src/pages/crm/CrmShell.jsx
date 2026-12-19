/**
 * CRM shell — the rail, the access gate, and the data every screen shares.
 *
 * Clients, requirements, inventory, engagement and shortlists are loaded once
 * here and passed down, because all four screens read the same rows and a
 * per-screen fetch would mean the list flickering every time you switch tabs.
 *
 * How it opens fast:
 *   - the screen you opened shows as soon as the data IT reads is in
 *     (NEEDS below) — Team or Settings don't wait for 3,000 listings; the rest
 *     loads right after, so switching tabs stays instant;
 *   - the last copy is kept on this device for 7 days (lib/localCache.js): a
 *     returning agent sees it at once, under a thin progress line, while the
 *     fresh copy loads. Dropped on sign-out and when access is taken away.
 */
import { learnCodes } from "../../lib/flatCodes";
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link, NavLink, Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { useCrmAccess } from "../../hooks/useCrmAccess";
import {
  fetchClients, fetchClientRequirements, leadTypeOf, fetchEngagement, fetchShortlists, fetchLastTouch, fetchLeadActivity,
  fetchClientOwnAnswers,
} from "../../lib/crmClients";
import { DEFAULT_CRM_SETTINGS, fetchCrmSettings } from "../../lib/crmSettings";
import { fetchPropertyInterest } from "../../lib/crmPropertyInterest";
import { fetchShareChannels } from "../../lib/marketing";
import { supabase, isSupabaseConfigured } from "../../lib/supabase";
import { C, CrmStyles, Empty, Loading } from "./crmUi";
import TopProgress from "../../components/TopProgress";
import { DAY_MS, dropCache, readCache, writeCache } from "../../lib/localCache";
import { prefetchWhenIdle } from "../../lib/prefetch";
import { EXEC_PHONE_TABS, HEAD_PHONE_TABS, PHONE_TABS, RAIL, execMayOpen, headMayOpen, sectionAllowed } from "./crmSections";
import { CALLING_EXEC, INVENTORY_HEAD, isSuperAdminEmail } from "../../lib/adminScopes";
import { setViewLogging } from "../../lib/inventoryHeads";
import { countWarnings, fetchMyAccess, logNumber, logPage, openSession } from "../../lib/staffWatch";
import { startNumberGuard } from "../../lib/numberGuard";
import { isViewingAs } from "../../lib/viewAsState";
import { forgetSavedRole } from "../../hooks/useCrmAccess";
import { fetchPriority } from "../../lib/crmPriority";
import { fetchExecFlats } from "../../lib/prioritySheet";
import { PHONE_CSS, PhoneNav, PhoneTopBar, usePhone } from "./mobile/phoneUi";
import { REFRESH_MS, fetchMobileSummary, waitingTotal } from "../../lib/crmMobile";
import { loadAreas } from "../../lib/areas";
import { pokeDigest } from "../../lib/followUps";
import { fetchWaPendingCount } from "../../lib/whatsappIntake";
import { fetchBrokerPhones } from "../../lib/crmBrokerMark";
import { CrmCityContext, CrmCityPicker, useCrmCityState } from "./CrmCity";

const CrmContext = createContext(null);
export const useCrm = () => useContext(CrmContext);

/** One retry without the optional columns — see lib/inventory.js for why. */
/**
 * One retry without a column a pending migration hasn't added yet.
 *
 * PostgREST rejects a whole select over one unknown name, so asking for
 * `maintenance` before its migration runs would blank every CRM screen that
 * reads inventory — not merely hide that one field. Measured on the public
 * map: 54 listings became 0.
 */
const OPTIONAL_INVENTORY_COLS = ["maintenance", "floor_number", "total_floors", "building_id", "unit_no", "unit_order", "sold_out_at", "sold_out_by"];

const isMissingColumn = (error) =>
  error?.code === "42703" ||
  error?.code === "PGRST204" ||
  /column .* does not exist/i.test(error?.message || "") ||
  /could not find the '.*' column/i.test(error?.message || "");

async function fetchInventory() {
  if (!isSupabaseConfigured || !supabase) return [];
  const cols =
    "property_id,posted_by,poster_name,poster_email,phone,city,area,nearby_areas,full_address,landmark," +
    "rent,deposit,maintenance,available_from,flat_type,bedrooms,bathrooms,floor_number,total_floors,furnishing,max_flatmates,gender_pref,occupants_allowed," +
    "amenities,house_rules,lifestyle,title,description,images,cover_image_url,status,is_verified," +
    "source,source_url,created_at,code,building_id,unit_no,unit_order,sold_out_at,sold_out_by";

  // Through inventory_full(): the poster's contact columns aren't readable off
  // the table by a signed-in account, staff included (lib/inventory.js).
  // A page at a time, up to 3,000 flats: the API returns at most 1,000 rows per request.
  const run = async (c) => {
    const rows = [];
    while (rows.length < 3000) {
      const { data, error } = await supabase.rpc("inventory_full").select(c)
        .order("created_at", { ascending: false }).order("property_id").range(rows.length, Math.min(rows.length + 1000, 3000) - 1);
      if (error) return { data: rows.length ? rows : null, error: rows.length ? null : error };
      if (!data?.length) break;
      rows.push(...data);
    }
    return { data: rows, error: null };
  };

  let { data, error } = await run(cols);
  if (error && isMissingColumn(error)) {
    console.warn(`[crm] inventory: ${error.message} — retrying without it. Run the pending migration.`);
    const trimmed = cols
      .split(",")
      .map((c) => c.trim())
      .filter((c) => !OPTIONAL_INVENTORY_COLS.includes(c))
      .join(",");
    ({ data, error } = await run(trimmed));
  }
  if (error) {
    console.warn(`[crm] inventory: ${error.message}`);
    return [];
  }
  return learnCodes(data ?? []);
}

function Gate({ children }) {
  const { loading, isStaff } = useCrmAccess();
  const { user, loading: authLoading } = useAuth();

  if (loading || authLoading) {
    return (
      <div className="crm" style={{ display: "grid", placeItems: "center", minHeight: "100vh" }}>
        <CrmStyles />
        <Loading label="Checking access…" />
      </div>
    );
  }

  if (!user) return <Navigate to="/auth?next=/crm" replace />;

  if (!isStaff) return <NotIn email={user.email} />;

  return children;
}

/** Not on the team, or on it and restricted by the super admin. */
function NotIn({ email }) {
  const [why, setWhy] = useState("");
  useEffect(() => { fetchMyAccess().then(setWhy, () => setWhy("none")); }, []);
  const paused = why === "restricted";
    return (
      <div className="crm" style={{ display: "grid", placeItems: "center", minHeight: "100vh", padding: 24 }}>
        <CrmStyles />
        <div style={{ maxWidth: 420, textAlign: "center" }}>
          <h1 style={{ fontSize: 22, fontWeight: 800, margin: "0 0 10px" }}>{paused ? "Your CRM access is paused" : "Not your door"}</h1>
          <p style={{ color: C.textDim, fontSize: 14, margin: "0 0 18px" }}>
            {paused ? <>The admin has paused CRM access for <span style={{ color: C.text }}>{email}</span>. Ask them to turn it back on.</>
              : <>The CRM is for MovEazy staff. You're signed in as{" "}
                <span style={{ color: C.text }}>{email}</span>, which isn't on the team list.</>}
          </p>
          <Link to="/" className="crm-btn crm-btn--primary" style={{ textDecoration: "none" }}>
            Back to MovEazy
          </Link>
        </div>
      </div>
    );
}

function Rail({ access }) {
  const { pathname } = useLocation();
  // WhatsApp flats waiting for a person: read on opening and on each section change.
  const section = pathname.split("/")[2] || "";
  const [badges, setBadges] = useState({});
  useEffect(() => {
    if (!access.isStaff) return undefined;
    let live = true;
    const put = (p) => { if (live) setBadges((b) => ({ ...b, ...p })); };
    fetchWaPendingCount().then((n) => put({ whatsapp: n }));
    if (access.role === "super_admin") countWarnings().then((n) => put({ staff: n }));
    return () => { live = false; };
  }, [access.isStaff, access.role, section]);
  return (
    <nav
      aria-label="CRM sections"
      style={{
        width: 56, flex: "none", background: C.surface, borderRight: `1px solid ${C.line}`,
        padding: "10px 0", display: "flex", flexDirection: "column", alignItems: "center", gap: 4,
      }}
    >
      {/* Which city the whole CRM shows (CrmCity.jsx). */}
      <div style={{ marginBottom: 6 }}><CrmCityPicker rail /></div>
      {RAIL.filter((r) => sectionAllowed(r, access)).map((r) => (
        <NavLink
          key={r.to}
          to={r.to}
          title={r.label}
          aria-label={r.label}
          className={pathname.startsWith(r.to) ? "crm-rail-item crm-rail-item--on" : "crm-rail-item"}
          style={{ textDecoration: "none", position: "relative" }}
        >
          {r.code}
          {r.badge && badges[r.badge] > 0 && (
            <span aria-label={`${badges[r.badge]} waiting`} style={{
              position: "absolute", top: -3, right: -3, minWidth: 16, height: 16, padding: "0 4px", borderRadius: 999,
              background: C.coral, color: "#fff", fontSize: 9.5, fontWeight: 700, display: "grid", placeItems: "center",
            }}>{badges[r.badge] > 99 ? "99+" : badges[r.badge]}</span>
          )}
        </NavLink>
      ))}
      <div style={{ flex: 1 }} />
      <Link to="/" title="Back to site" aria-label="Back to site" className="crm-rail-item" style={{ textDecoration: "none" }}>
        ←
      </Link>
    </nav>
  );
}

/** Everything the shell loads, and how. */
const LOADERS = {
  clients: fetchClients,
  requirements: fetchClientRequirements,
  inventory: fetchInventory,
  engagement: fetchEngagement,
  shortlists: fetchShortlists,
  touches: fetchLastTouch,
  settings: fetchCrmSettings,
  // May legitimately come back empty: [] on a project without the marketing
  // migration, and the share menu then degrades to the plain per-platform link.
  marketingChannels: fetchShareChannels,
  ownAnswers: fetchClientOwnAnswers,
  // [] until crm_client_property_interest.sql is run.
  interest: fetchPropertyInterest,
  leads: fetchLeadActivity,
  // Who is in Priority closures, and from when (crm_priority.sql).
  priority: fetchPriority,
  // Broker numbers, for the Broker badge on leads ([] if unreadable; crm_mark_broker.sql).
  brokerPhones: fetchBrokerPhones,
};
const ALL = Object.keys(LOADERS);

/**
 * What each screen reads from the shared data — it opens once these are in.
 * A screen not listed waits for everything (the safe default for a new one).
 */
const NEEDS = {
  clients: ALL,
  pipeline: ["clients", "requirements", "engagement", "touches", "brokerPhones"],
  properties: ["inventory", "requirements", "clients", "marketingChannels"],
  brokers: ["inventory", "clients", "requirements"],
  priority: ["clients", "requirements", "inventory", "shortlists", "touches", "ownAnswers", "interest", "settings", "priority", "brokerPhones"],
  "follow-ups": ["clients", "touches", "engagement", "ownAnswers", "requirements", "brokerPhones"],
  // The phone's own screens read their own RPCs (crm_mobile.sql).
  home: [],
  "partner-payments": [],
  "partner-usage": [],
  "broker-leads": [],
  "qr-scans": [],
  "lead-requests": [],
  deals: ["inventory"],
  "society-leads": [],
  "owner-qr": [],
  societies: [],
  buildings: ["inventory"],
  ops: ["inventory"],
  visits: ["clients", "inventory", "requirements", "settings", "brokerPhones"],
  notifications: ["inventory", "clients"],
  payments: ["clients"],
  "app-analytics": [],
  team: [],
  settings: ["settings", "clients", "requirements", "inventory"],
};
export function needsFor(pathname) {
  const seg = String(pathname || "").split("/")[2] || "clients";
  return NEEDS[seg] ?? ALL;
}

/** What a screen sees for data still on its way: empty, never undefined. */
const PENDING = Object.fromEntries(ALL.map((k) => [k, k === "settings" ? { ...DEFAULT_CRM_SETTINGS } : []]));

const CACHE_NAME = "crm";
const CACHE_MAX_AGE = 7 * DAY_MS;

export default function CrmShell() {
  const access = useCrmAccess();
  const { user } = useAuth();
  const { pathname, search } = useLocation();

  /** key -> rows. A key is absent until its first answer (or the saved copy) is in. */
  const [data, setData] = useState({});
  const [error, setError] = useState("");
  /** Showing the saved copy while the fresh one loads. */
  const [refreshing, setRefreshing] = useState(false);
  const round = useRef(0);
  const exec = access.role === CALLING_EXEC;

  const load = useCallback(async ({ first = [] } = {}) => {
    const mine = ++round.current;
    const fetchKey = async (k) => {
      try {
        // An executive gets the live flats without owners' contacts (crm_priority_sheet.sql).
        const rows = await (exec && k === "inventory" ? fetchExecFlats() : LOADERS[k]());
        if (round.current === mine) setData((d) => ({ ...d, [k]: rows }));
        return [k, rows];
      } catch (e) {
        if (round.current === mine) setError(e?.message || "Could not load the CRM.");
        throw e;
      }
    };
    try {
      // The open screen's data first; the rest once it is in, so it doesn't
      // compete for the connection with what is on screen.
      const head = first.filter((k) => LOADERS[k]);
      const tail = ALL.filter((k) => !head.includes(k));
      const got = await Promise.all(head.map(fetchKey));
      got.push(...(await Promise.all(tail.map(fetchKey))));
      if (round.current !== mine) return;
      setError("");
      writeCache(user?.uid, CACHE_NAME, Object.fromEntries(got));
    } catch {
      /* error already set */
    } finally {
      if (round.current === mine) setRefreshing(false);
    }
  }, [user?.uid, exec]);

  // The areas list, so matching counts a wider area's flats (lib/areas.js).
  useEffect(() => { loadAreas(); }, []);
  // Today's 9:30 follow-up summary, if cron hasn't sent it yet (crm_follow_ups.sql).
  useEffect(() => { if (!access.loading && access.isStaff && !exec) pokeDigest(); }, [access.loading, access.isStaff, exec]);

  // Open: the saved copy if there is one, then the fresh data either way.
  const opened = useRef(false);
  useEffect(() => {
    if (access.loading || !access.isStaff || opened.current) return;
    opened.current = true;
    (async () => {
      const saved = await readCache(user?.uid, CACHE_NAME, CACHE_MAX_AGE);
      if (saved && ALL.every((k) => k in saved)) {
        learnCodes(saved.inventory);
        setData((d) => ({ ...saved, ...d }));
        setRefreshing(true);
      }
      load({ first: needsFor(window.location.pathname) });
    })();
  }, [access.loading, access.isStaff, load, user?.uid]);

  // No longer staff: nothing of the CRM stays on this device.
  useEffect(() => {
    if (!access.loading && !access.isStaff && user?.uid) dropCache(user.uid, CACHE_NAME);
  }, [access.loading, access.isStaff, user?.uid]);

  // Everyone but the super admin: numbers hidden until tapped (numberGuard.js),
  // and what they do is logged (crm_staff_watch.sql). Before the first paint.
  const watched = !access.loading && access.isStaff && !isSuperAdminEmail(access.email);
  setViewLogging(watched && !isViewingAs());
  useLayoutEffect(() => (watched ? startNumberGuard(logNumber) : undefined), [watched]);
  useEffect(() => { if (watched) openSession(); }, [watched]);
  useEffect(() => {
    if (watched) logPage(pathname, RAIL.find((r) => pathname.startsWith(r.to))?.label ?? pathname);
  }, [watched, pathname]);
  // Restricted or taken off the team while the CRM is open: out within a minute,
  // or the moment they come back to the tab. (The database refuses them at once.)
  useEffect(() => {
    if (!watched) return undefined;
    const look = () => {
      if (document.visibilityState === "hidden") return;
      fetchMyAccess().then(async (a) => {
        if (a !== "restricted" && a !== "none") return;
        forgetSavedRole(access.email);
        await dropCache(user?.uid, CACHE_NAME);
        window.location.reload();
      }, () => { /* offline, or a hiccup: look again next time */ });
    };
    const t = setInterval(look, 60_000);
    document.addEventListener("visibilitychange", look);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", look); };
  }, [watched, access.email, user?.uid]);

  // The CRM screens agents move between, fetched while the browser is idle.
  useEffect(() => prefetchWhenIdle([
    () => import("./CrmClientsPage"), () => import("./CrmPropertiesPage"), () => import("./CrmPipelinePage"),
    () => import("./CrmVisitsPage"), () => import("./CrmNotificationsPage"),
  ], { delay: 4000 }), []);

  /** Patch one client in place — avoids refetching 4000 rows after a chip tap. */
  const patchClient = useCallback((updated) => {
    setData((d) =>
      d.clients ? { ...d, clients: d.clients.map((c) => (c.id === updated.id ? { ...c, ...updated } : c)) } : d,
    );
  }, []);

  const reload = useCallback(() => load(), [load]);
  const ready = needsFor(pathname).every((k) => k in data);

  // On a phone: Home's numbers (and the Alerts badge), read on open and every
  // hour after, or when pulled again.
  const phone = usePhone();
  const [summary, setSummary] = useState(null);
  const [summaryBusy, setSummaryBusy] = useState(false);
  const loadSummary = useCallback(async () => {
    setSummaryBusy(true);
    try { setSummary(await fetchMobileSummary()); } catch { /* the screens say so themselves */ }
    finally { setSummaryBusy(false); }
  }, []);
  useEffect(() => {
    if (!phone || access.loading || !access.isStaff || exec) return undefined;
    loadSummary();
    const t = setInterval(loadSummary, REFRESH_MS);
    return () => clearInterval(t);
  }, [phone, access.loading, access.isStaff, exec, loadSummary]);

  // The city the CRM shows (CrmCity.jsx): clients, and flats, of that city only —
  // and everything that belongs to a client goes with them.
  const cityState = useCrmCityState(user?.email, !access.loading && access.isStaff);
  const { inCity, city } = cityState;
  const shown = useMemo(() => {
    const clients = (data.clients ?? []).filter((c) => inCity(c.city));
    const ids = new Set(clients.map((c) => c.id));
    const mine = (rows) => (Array.isArray(rows) ? rows.filter((r) => !r?.client_id || ids.has(r.client_id)) : rows);
    return {
      clients,
      inventory: (data.inventory ?? []).filter((i) => inCity(i.city)),
      requirements: mine(data.requirements),
      shortlists: mine(data.shortlists),
      priority: mine(data.priority),
      interest: mine(data.interest),
    };
  }, [data.clients, data.inventory, data.requirements, data.shortlists, data.priority, data.interest, inCity]);

  // The daily work (Follow-ups, Pipeline, Priority closures, the day's tasks)
  // is Active leads only; Probable and Dormant live under Clients (lead_types.sql).
  const activeClients = useMemo(() => shown.clients.filter((c) => leadTypeOf(c) === "active"), [shown.clients]);
  const value = useMemo(
    () => ({
      ...PENDING, ...data,
      // Pending keys stay pending (absent) so screens wait for them as before.
      ...Object.fromEntries(Object.entries(shown).filter(([k]) => k in data)),
      allClients: data.clients ?? [], allInventory: data.inventory ?? [],
      city, cityState, activeClients, access, user, reload, patchClient, setData, phone, summary, summaryBusy, loadSummary,
    }),
    [data, shown, city, cityState, activeClients, access, user, reload, patchClient, phone, summary, summaryBusy, loadSummary],
  );

  // A City Inventory Head opens only their sections (crmSections.js); the
  // database refuses the rest anyway (city_inventory_head.sql).
  const head = access.role === INVENTORY_HEAD;
  // Clients opens for them only as a Priority client's Record (?client=…).
  if (!access.loading && head && (!headMayOpen(pathname) || (pathname.startsWith("/crm/clients") && !/[?&]client=/.test(search)))) {
    return <Navigate to="/crm/priority" replace />;
  }
  // A Calling executive: their three sections only.
  if (!access.loading && exec && !execMayOpen(pathname)) return <Navigate to="/crm/priority" replace />;

  if (phone) {
    return (
      <CrmCityContext value={cityState}>
      <Gate>
        <div className="crm crm--phone" style={{ display: "flex", flexDirection: "column", height: "100dvh", minHeight: 0, overflow: "hidden" }}>
          <CrmStyles />
          <style>{PHONE_CSS}</style>
          <TopProgress active={refreshing} color={C.accent} />
          <PhoneTopBar head={head || exec} />
          <main className="crm-ph-main">
            {!ready && !error && <Loading label="Loading the workspace…" />}
            {!ready && error && <Empty>{error}</Empty>}
            {ready && (
              <CrmContext.Provider value={value}>
                <Outlet />
              </CrmContext.Provider>
            )}
          </main>
          <PhoneNav badge={waitingTotal(summary)} tabs={exec ? EXEC_PHONE_TABS : head ? HEAD_PHONE_TABS : PHONE_TABS} />
        </div>
      </Gate>
      </CrmCityContext>
    );
  }

  return (
    <CrmCityContext value={cityState}>
    <Gate>
      <div className="crm" style={{ display: "flex", height: "100vh", overflow: "hidden" }}>
        <CrmStyles />
        {/* The phone's own screens (Home, Partner payments, Partner usage) open on a laptop too: their styles,
            at a readable width. Every rule is crm-ph-* or .crm--phone, so nothing else changes. */}
        <style>{`${PHONE_CSS}
.crm:not(.crm--phone) .crm-ph-page { width: 100%; max-width: 820px; margin: 0 auto; }`}</style>
        <TopProgress active={refreshing} color={C.accent} />
        <Rail access={access} />
        {/* The frame is the screen's height and clips; a page that doesn't scroll its own
            panels (Home, Partner payments, QR scans…) scrolls here instead of being cut off. */}
        <main style={{ flex: 1, minWidth: 0, minHeight: 0, overflowY: "auto", display: "flex", flexDirection: "column" }}>
          {!ready && !error && <Loading label="Loading the workspace…" />}
          {!ready && error && <Empty>{error}</Empty>}
          {ready && (
            <CrmContext.Provider value={value}>
              <Outlet />
            </CrmContext.Provider>
          )}
        </main>
      </div>
    </Gate>
    </CrmCityContext>
  );
}
