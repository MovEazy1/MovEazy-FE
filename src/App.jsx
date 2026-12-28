import { lazy, Suspense, useEffect, useState } from "react";
import { BrowserRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { LoginModalProvider } from "./context/LoginModalContext";
import { VisitCartProvider } from "./context/VisitCartContext";
import ErrorBoundary from "./components/ErrorBoundary";
import RequirePhoneModal from "./components/RequirePhoneModal";
import ClaimEarlierViews from "./components/ClaimEarlierViews";
import RequirePhoneForListing from "./components/RequirePhoneForListing";
import { useSessionTracking } from "./hooks/useSessionTracking";
import { isPhoneNow } from "./pages/crm/mobile/phoneQuery";
import { hasStoredSession } from "./lib/supabase";
import { RouteHandOff } from "./lib/prerender";
import { VIEW_AS_EVENT, VIEW_AS_PATH, isViewingAs } from "./lib/viewAsState";
import { CITIES, cityBySlug, setSiteCity, useSiteCity } from "./lib/cities";

// Lazy like every page: the tenant home pulls in the map, the swipe deck and
// the landing kit, and the CRM, owner and partner apps were downloading all of
// it before their own code could even start.
const ForkHome = lazy(() => import("./pages/ForkHome"));
// "Which city are you searching in?" — loaded only for a first visit to a page that lists flats.
const CityPrompt = lazy(() => import("./components/city/CityPicker").then((m) => ({ default: m.CityPrompt })));
// The super admin's "view as a user" portal and the bar shown while doing it.
const SuperAdminViewAs = lazy(() => import("./pages/SuperAdminViewAs"));
const ViewAsBanner = lazy(() => import("./components/ViewAsBanner"));
const Profile = lazy(() => import("./pages/Profile"));
const SupabaseLogin = lazy(() => import("./pages/SupabaseLogin"));
/**
 * Self-serve browsing is off for launch.
 *
 * The map and the list let someone page through the whole inventory on their
 * own, which is the opposite of what we are selling: a seeker tells us what
 * they want, sees the five best homes for it, and then our team goes and finds
 * the rest across every portal there is. Leaving an "explore 400 flats" surface
 * next to that turns a concierge into a search box.
 *
 * So the browse routes are switched off here rather than deleted — MapView.jsx,
 * MapPage.jsx and Listings.jsx are untouched on disk, and turning them back on
 * is uncommenting these two lines and the two routes below. Everything that
 * used to link into them now lands on /matches (the five) or /property/:id (one
 * specific home), so no link in the wild — or in a customer's WhatsApp — breaks.
 *
 * const MapPage = lazy(() => import("./pages/MapPage"));
 */
const PropertyPage = lazy(() => import("./pages/PropertyPage"));
const CuratedProperties = lazy(() => import("./pages/CuratedProperties"));
const TopMatches = lazy(() => import("./pages/TopMatches"));
const HowItWorks = lazy(() => import("./pages/HowItWorks"));
const About = lazy(() => import("./pages/About"));
const Terms = lazy(() => import("./pages/Terms"));
const Storefront = lazy(() => import("./pages/Storefront"));
const CuratedSwipe = lazy(() => import("./pages/CuratedSwipe"));
const BuildingPage = lazy(() => import("./pages/BuildingPage"));
const VisitAdPage = lazy(() => import("./pages/VisitAdPage"));
const TenantPreview = lazy(() => import("./pages/tenant/TenantPreview"));
const TenantProfilePage = lazy(() => import("./pages/tenant/TenantProfilePage"));
const Privacy = lazy(() => import("./pages/Privacy"));
const Contact = lazy(() => import("./pages/Contact"));
const RefundPolicy = lazy(() => import("./pages/Policies").then((m) => ({ default: m.RefundPolicy })));
const DeliveryPolicy = lazy(() => import("./pages/Policies").then((m) => ({ default: m.DeliveryPolicy })));
const ListMyFlat = lazy(() => import("./pages/ListMyFlat"));
const AdminDatabase = lazy(() => import("./pages/AdminDatabase"));
const Visits = lazy(() => import("./pages/Visits"));
const Shortlists = lazy(() => import("./pages/Shortlists"));
const RentManagement = lazy(() => import("./pages/RentManagement"));
const MyProperties = lazy(() => import("./pages/MyProperties"));
const SuperAdminPanel = lazy(() => import("./pages/SuperAdminPanel"));
const AnalyticsDashboard = lazy(() => import("./pages/AnalyticsDashboard"));
const OpsDashboard = lazy(() => import("./pages/OpsDashboard"));
const MarketingShell = lazy(() => import("./pages/marketing/MarketingShell"));
const MarketingIndex = lazy(() =>
  import("./pages/marketing/MarketingShell").then((m) => ({ default: m.MarketingIndex })),
);
const MarketingChannel = lazy(() => import("./pages/marketing/MarketingChannel"));
const CrmShell = lazy(() => import("./pages/crm/CrmShell"));
const CrmAppAnalyticsPage = lazy(() => import("./pages/crm/CrmAppAnalyticsPage"));
const CrmClientsPage = lazy(() => import("./pages/crm/CrmClientsPage"));
const CrmPipelinePage = lazy(() => import("./pages/crm/CrmPipelinePage"));
const CrmFeedbackPage = lazy(() => import("./pages/crm/CrmFeedbackPage"));
const CrmPropertiesPage = lazy(() => import("./pages/crm/CrmPropertiesPage"));
const CrmPropertyForm = lazy(() => import("./pages/crm/CrmPropertyForm"));
const CrmBrokersPage = lazy(() => import("./pages/crm/CrmBrokersPage"));
const CrmBrokerLeadsPage = lazy(() => import("./pages/crm/CrmBrokerLeadsPage"));
const CrmQrScansPage = lazy(() => import("./pages/crm/CrmQrScansPage"));
const CrmLeadRequestsPage = lazy(() => import("./pages/crm/CrmLeadRequestsPage"));
const CrmBuildingsPage = lazy(() => import("./pages/crm/CrmBuildingsPage"));
const CrmSocietiesPage = lazy(() => import("./pages/crm/CrmSocietiesPage"));
const CrmBuildingEditor = lazy(() => import("./pages/crm/CrmBuildingEditor"));
const CrmVisitsPage = lazy(() => import("./pages/crm/CrmVisitsPage"));
const CrmNotificationsPage = lazy(() => import("./pages/crm/CrmNotificationsPage"));
const CrmTeamPage = lazy(() => import("./pages/crm/CrmTeamPage"));
const CrmPaymentsPage = lazy(() => import("./pages/crm/CrmPaymentsPage"));
const CrmSettingsPage = lazy(() => import("./pages/crm/CrmSettingsPage"));
const CrmAreasPage = lazy(() => import("./pages/crm/CrmAreasPage"));
const CrmSocietyProspectsPage = lazy(() => import("./pages/crm/CrmSocietyProspectsPage"));
const CrmDealsPage = lazy(() => import("./pages/crm/CrmDealsPage"));
const CrmStealDealsPage = lazy(() => import("./pages/crm/CrmDealsPage").then((m) => ({ default: m.CrmStealDealsPage })));
const CrmSocietyLeadsPage = lazy(() => import("./pages/crm/CrmSocietyLeadsPage"));
const CrmRentAgreementsPage = lazy(() => import("./pages/crm/CrmRentAgreementsPage"));
const CrmRentalGuidePage = lazy(() => import("./pages/crm/CrmRentalGuidePage"));
// Rent agreements: the person's own agreements + request form, the party sign
// page, and the vendor app (vendor.moveazy.co.in). See rent_agreements.sql.
const RentAgreements = lazy(() => import("./pages/RentAgreements"));
const MovedInPage = lazy(() => import("./pages/movedIn/MovedInPage"));
const ReferralLanding = lazy(() => import("./pages/movedIn/ReferralLanding"));
const AgreementView = lazy(() => import("./pages/AgreementView"));
const RentSign = lazy(() => import("./pages/RentSign"));
const VendorApp = lazy(() => import("./pages/vendor/VendorApp"));
// The broker app. Its own route tree: at /partners here, and at the root of
// partners.moveazy.co.in (same deployment, same bundle — see lib/partners.js).
const PartnerApp = lazy(() => import("./pages/partners/PartnerApp"));
const SocietyApp = lazy(() => import("./pages/society/SocietyApp"));
const ExploreSocieties = lazy(() => import("./pages/societies/ExploreSocieties"));
// "Find my home": five ways to find a flat, and the two deal lists (find_deals.sql).
const FindHub = lazy(() => import("./pages/find/FindHub"));
const StealDeals = lazy(() => import("./pages/find/StealDeals"));
const DealOfTheDay = lazy(() => import("./pages/find/DealOfTheDay"));
// Societies MovEazy partners onboarded, and each one's page (society_partners.sql).
const FindSocieties = lazy(() => import("./pages/find/FindSocieties"));
const FindSocietyPage = lazy(() => import("./pages/find/FindSocietyPage"));
const RentalGuide = lazy(() => import("./pages/guide/RentalGuide"));
// A visit with a MovEazy partner: meeting spot, "I am coming", live map (partner_live_visits.sql).
const TenantLiveVisit = lazy(() => import("./pages/TenantLiveVisit"));
const TenantVisitBubble = lazy(() => import("./pages/TenantLiveVisit").then((m) => ({ default: m.TenantVisitBubble })));
const SocietyPage = lazy(() => import("./pages/societies/SocietyPage"));
// The owner app: /owners here, the root of owners.moveazy.co.in.
const OwnerApp = lazy(() => import("./pages/owners/OwnerApp"));
const CrmInventoryOpsPage = lazy(() => import("./pages/crm/CrmInventoryOpsPage"));
const CrmHome = lazy(() => import("./pages/crm/mobile/CrmHome"));
const CrmBuildingTenantsPage = lazy(() => import("./pages/crm/CrmBuildingTenantsPage"));
const CrmTenantViewsPage = lazy(() => import("./pages/crm/CrmTenantViewsPage"));
const CrmPriorityPage = lazy(() => import("./pages/crm/CrmPriorityPage"));
const CrmInventoryRequestsPage = lazy(() => import("./pages/crm/CrmInventoryRequestsPage"));
const CrmStaffPage = lazy(() => import("./pages/crm/CrmStaffPage"));
const CrmFollowUpsPage = lazy(() => import("./pages/crm/CrmFollowUpsPage"));
const CrmWhatsAppPage = lazy(() => import("./pages/crm/CrmWhatsAppPage"));
const CrmPartnerPayments = lazy(() => import("./pages/crm/mobile/CrmPartnerPayments"));
const CrmPartnerUsage = lazy(() => import("./pages/crm/mobile/CrmPartnerUsage"));
/**
 * The CRM page being opened, fetched at start-up beside sign-in and the CRM's
 * data. As a lazy route it only began downloading once the workspace had
 * finished loading — one more wait, every time the CRM was opened. The same
 * import() as the lazy page above, so the same file, fetched once.
 */
function prefetchCrmPage(path) {
  const [, , seg = "", rest = ""] = path.split("/");
  const page = {
    "": () => (isPhoneNow() ? import("./pages/crm/mobile/CrmHome") : import("./pages/crm/CrmClientsPage")),
    home: () => import("./pages/crm/mobile/CrmHome"),
    priority: () => import("./pages/crm/CrmPriorityPage"),
    "follow-ups": () => import("./pages/crm/CrmFollowUpsPage"),
    whatsapp: () => import("./pages/crm/CrmWhatsAppPage"),
    "partner-payments": () => import("./pages/crm/mobile/CrmPartnerPayments"),
    "partner-usage": () => import("./pages/crm/mobile/CrmPartnerUsage"),
    clients: () => import("./pages/crm/CrmClientsPage"),
    pipeline: () => import("./pages/crm/CrmPipelinePage"),
    properties: () => (rest ? import("./pages/crm/CrmPropertyForm") : import("./pages/crm/CrmPropertiesPage")),
    brokers: () => import("./pages/crm/CrmBrokersPage"),
    "broker-leads": () => import("./pages/crm/CrmBrokerLeadsPage"),
    "qr-scans": () => import("./pages/crm/CrmQrScansPage"),
    "tenant-views": () => import("./pages/crm/CrmTenantViewsPage"),
    "lead-requests": () => import("./pages/crm/CrmLeadRequestsPage"),
    "owner-qr": () => import("./pages/crm/CrmBuildingsPage"),
    societies: () => import("./pages/crm/CrmSocietiesPage"),
    buildings: () => import("./pages/crm/CrmBuildingEditor"),
    ops: () => import("./pages/crm/CrmInventoryOpsPage"),
    visits: () => import("./pages/crm/CrmVisitsPage"),
    notifications: () => import("./pages/crm/CrmNotificationsPage"),
    payments: () => import("./pages/crm/CrmPaymentsPage"),
    "app-analytics": () => import("./pages/crm/CrmAppAnalyticsPage"),
    team: () => import("./pages/crm/CrmTeamPage"),
    settings: () => import("./pages/crm/CrmSettingsPage"),
    areas: () => import("./pages/crm/CrmAreasPage"),
    "society-prospects": () => import("./pages/crm/CrmSocietyProspectsPage"),
    deals: () => import("./pages/crm/CrmDealsPage"),
    "steal-deals": () => import("./pages/crm/CrmDealsPage"),
    "society-leads": () => import("./pages/crm/CrmSocietyLeadsPage"),
    "inventory-requests": () => import("./pages/crm/CrmInventoryRequestsPage"),
    staff: () => import("./pages/crm/CrmStaffPage"),
  }[seg];
  import("./pages/crm/CrmShell").catch(() => {});
  page?.().catch(() => {});
}
if (typeof window !== "undefined" && /^\/crm(\/|$)/.test(window.location.pathname)) prefetchCrmPage(window.location.pathname);

/**
 * A first-time visitor on the home page: its flats and settings are asked for
 * now, while the home page's own code is still on its way, instead of after it
 * has arrived and drawn. Public reads (lib/inventory, lib/landingSettings), and
 * the page picks up these same requests.
 */
if (typeof window !== "undefined" && window.location.pathname === "/"
  && !/^(partners|owners?|society|tenant|vendor)\./i.test(window.location.hostname) && !hasStoredSession()) {
  import("./lib/inventory").then((m) => m.fetchShowcaseInventory()).catch(() => {});
  import("./lib/landingSettings").then((m) => m.fetchLandingSettings()).catch(() => {});
}

/**
 * A flat's page opened from a link (WhatsApp, a door QR): the flat and its
 * first photo are asked for now, alongside the page's own code rather than
 * after it (lib/inventory prefetchListing; the page takes the same request).
 */
if (typeof window !== "undefined" && !/^(partners|owners?|society)\./i.test(window.location.hostname)) {
  const m = /^\/property\/([^/?#]+)/.exec(window.location.pathname);
  if (m) import("./lib/inventory").then((inv) => inv.prefetchListing(decodeURIComponent(m[1]))).catch(() => {});
}

const IS_OWNER_HOST = typeof window !== "undefined" && /^owners?\./i.test(window.location.hostname);
const IS_PARTNER_HOST = typeof window !== "undefined" && /^partners\./i.test(window.location.hostname);
// society.moveazy.co.in: MovEazy Society, for society managers and guards (pages/society/).
const IS_SOCIETY_HOST = typeof window !== "undefined" && /^society\./i.test(window.location.hostname);
// tenant.moveazy.co.in: the whole site, but its front door is the tenant app.
const IS_TENANT_HOST = typeof window !== "undefined" && /^tenants?\./i.test(window.location.hostname);
// vendor.moveazy.co.in: MovEazy Vendor, the local agreement shop's app (pages/vendor/).
const IS_VENDOR_HOST = typeof window !== "undefined" && /^vendor\./i.test(window.location.hostname);

function PageLoader() {
  return (
    <div
      style={{
        display: "flex",
        justifyContent: "center",
        alignItems: "center",
        minHeight: "50vh",
        fontSize: 16,
        color: "#64748b",
      }}
    >
      Loading…
    </div>
  );
}

/**
 * Everything that used to open the map still opens something.
 *
 * Two shapes arrive here. `/map?listingId=MZ-123` is one specific home — every
 * share link we have ever sent forwards to it — and that becomes /property/:id,
 * carrying its UTM parameters and `mz_s` token across so the open still
 * attributes. A bare `/map` was "let me browse", and that becomes the five
 * matches, which is the answer we now give to that question.
 */
function MapRedirect() {
  const location = useLocation();
  const params = new URLSearchParams(location.search);
  const listingId = String(params.get("listingId") || "").trim();
  if (!listingId) return <Navigate to="/matches" replace state={location.state} />;
  params.delete("listingId");
  const qs = params.toString();
  return (
    <Navigate
      to={`/property/${encodeURIComponent(listingId)}${qs ? `?${qs}` : ""}`}
      replace
      state={location.state}
    />
  );
}

function ProfileRoute({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <PageLoader />;
  if (!user) return <Navigate to="/auth?next=/profile" replace />;
  return children;
}

function SessionTrackerComponent() {
  useSessionTracking();
  return (
    <>
      {/* A signed-out visitor whose session opened directly on a property
          (a shared /p/:id link) must sign in before seeing it. If they do,
          the phone gate below picks up next for an account with none on file. */}
      <RequirePhoneForListing />
      {/* Sits above every route: a signed-in account with no mobile number
          saved is asked for one before it can use the app. */}
      <RequirePhoneModal />
      <ClaimEarlierViews />
      <AppRoutes />
      <CityPromptSlot />
      <TenantVisitBubbleSlot />
      <ViewAsBannerSlot />
    </>
  );
}

/**
 * The live-visit bubble on the tenant site, for a signed-in tenant only — not
 * on the partner, owner or society apps, nor in the CRM.
 */
function TenantVisitBubbleSlot() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  if (!user || IS_OWNER_HOST || IS_SOCIETY_HOST || IS_PARTNER_HOST || IS_VENDOR_HOST) return null;
  if (/^\/(crm|partners|owners|society|admin)(\/|$)/.test(pathname)) return null;
  return <Suspense fallback={null}><TenantVisitBubble /></Suspense>;
}

/** A first visit to a page that lists flats asks which city (components/city/CityPicker.jsx). */
function CityPromptSlot() {
  const { pathname } = useLocation();
  const { chosen } = useSiteCity();
  if (chosen || IS_OWNER_HOST || IS_SOCIETY_HOST || IS_PARTNER_HOST || IS_VENDOR_HOST) return null;
  if (!/^\/(tenant|find(\/[^/]*)?|matches|map)?\/?$/.test(pathname)) return null;
  return <Suspense fallback={null}><CityPrompt /></Suspense>;
}

/** /bangalore, /mumbai…: the home page for that city, remembered on this device. */
function CityHome({ slug }) {
  useState(() => setSiteCity(cityBySlug(slug)?.name));
  return IS_TENANT_HOST ? <ForkHome tenantEntry /> : <ForkHome />;
}
const CITY_ALIASES = { bengaluru: "bangalore", gurgaon: "gurugram", "new-delhi": "delhi", bombay: "mumbai" };

/** Loads the view-as bar only while the super admin is viewing as someone. */
function ViewAsBannerSlot() {
  const [on, setOn] = useState(isViewingAs);
  useEffect(() => {
    const sync = () => setOn(isViewingAs());
    window.addEventListener(VIEW_AS_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(VIEW_AS_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);
  return on ? <Suspense fallback={null}><ViewAsBanner /></Suspense> : null;
}

function AppRoutes() {
  // The link a shop sends: one agreement, open to whoever holds it, on every host.
  if (typeof window !== "undefined" && /^\/agreement\/?$/.test(window.location.pathname)) {
    return (
      <Suspense fallback={<PageLoader />}>
        <RouteHandOff />
        <AgreementView />
      </Suspense>
    );
  }
  // vendor.moveazy.co.in: the local agreement shop's app, nothing else.
  if (IS_VENDOR_HOST) {
    return (
      <Suspense fallback={<PageLoader />}>
        <RouteHandOff />
        <Routes>
          <Route path="/*" element={<VendorApp />} />
        </Routes>
      </Suspense>
    );
  }
  // Rent agreements work on every host: the list/request at /rent, and the
  // party sign page at /rent/sign/:token (the link sign-in lands here). The
  // requester's role follows the app it opens in.
  if (typeof window !== "undefined" && /^\/rent(\/|$)/.test(window.location.pathname)) {
    const rentRole = IS_OWNER_HOST ? "owner" : IS_PARTNER_HOST ? "broker" : "tenant";
    return (
      <Suspense fallback={<PageLoader />}>
        <RouteHandOff />
        <Routes>
          <Route path="/rent" element={<RentAgreements role={rentRole} />} />
          <Route path="/rent/sign/:token" element={<RentSign />} />
          <Route path="/rent/a/:id" element={<AgreementView />} />
          <Route path="/rent/*" element={<Navigate to="/rent" replace />} />
        </Routes>
      </Suspense>
    );
  }
  if (IS_OWNER_HOST) {
    return (
      <Suspense fallback={<PageLoader />}>
        <RouteHandOff />
        <Routes>
          <Route path="/*" element={<OwnerApp />} />
        </Routes>
      </Suspense>
    );
  }
  if (IS_SOCIETY_HOST) {
    return (
      <Suspense fallback={<PageLoader />}>
        <RouteHandOff />
        <Routes>
          <Route path="/*" element={<SocietyApp />} />
        </Routes>
      </Suspense>
    );
  }
  if (IS_PARTNER_HOST) {
    return (
      <Suspense fallback={<PageLoader />}>
        <RouteHandOff />
        <Routes>
          <Route path="/*" element={<PartnerApp />} />
        </Routes>
      </Suspense>
    );
  }
  return (
    <Suspense fallback={<PageLoader />}>
      <RouteHandOff />
      <Routes>
        <Route path="/" element={IS_TENANT_HOST ? <ForkHome tenantEntry /> : <ForkHome />} />
        <Route path="/tenant" element={<ForkHome tenantEntry />} />
        {CITIES.map((c) => <Route key={c.slug} path={`/${c.slug}`} element={<CityHome slug={c.slug} />} />)}
        {Object.entries(CITY_ALIASES).map(([alias, slug]) => <Route key={alias} path={`/${alias}`} element={<Navigate to={`/${slug}`} replace />} />)}
        <Route path="/partners/*" element={<PartnerApp />} />
        <Route path="/society/*" element={<SocietyApp />} />
        {/* Explore societies (MovEazy Society's flats), live once the CRM switches it on. */}
        <Route path="/find" element={<FindHub />} />
        <Route path="/find/steal-deals" element={<StealDeals />} />
        <Route path="/find/deal-of-the-day" element={<DealOfTheDay />} />
        <Route path="/find/societies" element={<FindSocieties />} />
        <Route path="/find/societies/:code" element={<FindSocietyPage />} />
        {/* The map-first renting guide (pages/guide), city-ready; /bangalore-rental-guide always opens Bangalore's. */}
        <Route path="/rental-guide" element={<RentalGuide />} />
        <Route path="/bangalore-rental-guide" element={<RentalGuide />} />
        <Route path="/my-visit/:id" element={<TenantLiveVisit />} />
        {/* Once the CRM closes a client: feedback, rent agreement, refer a friend (moved_in.sql). */}
        <Route path="/moved-in/:token" element={<MovedInPage />} />
        <Route path="/r/:code" element={<ReferralLanding />} />
        <Route path="/societies" element={<ExploreSocieties />} />
        <Route path="/societies/:code" element={<SocietyPage />} />
        <Route path="/owners/*" element={<OwnerApp />} />
        {/* Browsing is off — see the note by the imports.
            <Route path="/map" element={<MapPage />} /> */}
        <Route path="/map" element={<MapRedirect />} />
        <Route path="/matches" element={<TopMatches />} />
        {/* One home, at its own address: where every shared link lands. */}
        <Route path="/property/:propertyId" element={<PropertyPage />} />
        {/* A broker's storefront: what their printed QR poster opens. */}
        <Route path="/b/:code" element={<Storefront />} />
        <Route path="/building/:code" element={<BuildingPage />} />
        {/* Meta ad landing pages: one button, Schedule a visit (visit_ad_pages.sql). /visit/<building code>,
            the earlier building-only address, opens the building's page too. */}
        <Route path="/visit/b/:code" element={<VisitAdPage kind="building" />} />
        <Route path="/visit/:id" element={<VisitAdPage kind="flat" />} />
        {/* A partner broker's curated list for their tenant (not MovEazy's /curated). */}
        <Route path="/c/:token" element={<CuratedSwipe />} />
        {/* The shortlist our team curated for one person. With a token it is the
            WhatsApp link and works signed out; without one it is the same set
            for whoever is signed in. */}
        <Route path="/curated" element={<CuratedProperties />} />
        <Route path="/curated/:token" element={<CuratedProperties />} />
        <Route path="/how-it-works" element={<HowItWorks />} />
        <Route path="/about" element={<About />} />
        <Route path="/terms" element={<Terms />} />
        <Route path="/preview/tenant" element={<TenantPreview />} />
        <Route path="/tenant-profile" element={<TenantProfilePage />} />
        <Route path="/privacy" element={<Privacy />} />
        <Route path="/contact" element={<Contact />} />
        {/* The two policies a payment gateway reads; the other names people (and gateways) look for land on them too. */}
        <Route path="/refund-policy" element={<RefundPolicy />} />
        <Route path="/cancellation-policy" element={<Navigate to="/refund-policy" replace />} />
        <Route path="/delivery-policy" element={<DeliveryPolicy />} />
        <Route path="/shipping-policy" element={<Navigate to="/delivery-policy" replace />} />
        <Route
          path="/list-my-flat"
          element={
            <ProfileRoute>
              <ListMyFlat />
            </ProfileRoute>
          }
        />
        <Route path="/admin" element={<AdminDatabase />} />
        {/* An old bookmark. It used to be a second browsing surface; it is now
            the same redirect the map is. */}
        <Route path="/recommendations" element={<MapRedirect />} />
        {/* Broker sign-up and the old broker CRM now live in the partner app. The
            pages stay in the tree for now; every link to them lands there. */}
        <Route path="/register-broker" element={<Navigate to="/partners" replace />} />
        <Route path="/my-properties" element={<MyProperties />} />
        <Route path="/superadmin" element={<SuperAdminPanel />} />
        <Route path="/analytics" element={<AnalyticsDashboard />} />
        {/* Day-on-day operating numbers. Gated per-email in Postgres
            (can_view_ops_dashboard) and granted from /superadmin — the people who
            open this are not staff, so it deliberately shows counts and no rows. */}
        <Route path="/dashboard" element={<OpsDashboard />} />
        {/* Marketing channel dashboards. Access is per-email and per-channel,
            gated inside MarketingShell and again in Postgres — the people who
            open these are channel owners, not staff. ":slug" is deliberate:
            adding a channel in /superadmin gives it a working URL with no
            deploy. */}
        <Route path="/marketing" element={<MarketingShell />}>
          <Route index element={<MarketingIndex />} />
          {/* /marketing/head included: it is a channel row like any other, flagged
              as the roll-up, so one route carries one access check. */}
          <Route path=":slug" element={<MarketingChannel />} />
        </Route>
        {/* Internal CRM. Access is gated inside CrmShell (staff roles), not here. */}
        <Route path="/crm" element={<CrmShell />}>
          {/* A phone opens on Home (pages/crm/mobile); a computer on Clients, as always. */}
          <Route index element={<Navigate to={isPhoneNow() ? "/crm/home" : "/crm/clients"} replace />} />
          <Route path="home" element={<CrmHome />} />
          <Route path="priority" element={<CrmPriorityPage />} />
          <Route path="follow-ups" element={<CrmFollowUpsPage />} />
          <Route path="whatsapp" element={<CrmWhatsAppPage />} />
          <Route path="partner-payments" element={<CrmPartnerPayments />} />
          <Route path="partner-usage" element={<CrmPartnerUsage />} />
          <Route path="partner-usage/:brokerId" element={<CrmPartnerUsage />} />
          <Route path="clients" element={<CrmClientsPage />} />
          <Route path="pipeline" element={<CrmPipelinePage />} />
          <Route path="properties" element={<CrmPropertiesPage />} />
          <Route path="properties/new" element={<CrmPropertyForm />} />
          <Route path="properties/:propertyId/edit" element={<CrmPropertyForm />} />
          <Route path="brokers" element={<CrmBrokersPage />} />
          <Route path="broker-leads" element={<CrmBrokerLeadsPage />} />
          <Route path="qr-scans" element={<CrmQrScansPage />} />
          <Route path="tenant-views" element={<CrmTenantViewsPage />} />
          <Route path="lead-requests" element={<CrmLeadRequestsPage />} />
          <Route path="owner-qr" element={<CrmBuildingsPage />} />
          <Route path="societies" element={<CrmSocietiesPage />} />
          <Route path="societies/:id" element={<CrmSocietiesPage />} />
          <Route path="buildings/new" element={<CrmBuildingEditor />} />
          <Route path="buildings/:id/tenants" element={<CrmBuildingTenantsPage />} />
          <Route path="buildings/:id" element={<CrmBuildingEditor />} />
          <Route path="ops" element={<CrmInventoryOpsPage />} />
          <Route path="visits" element={<CrmVisitsPage />} />
          <Route path="notifications" element={<CrmNotificationsPage />} />
          <Route path="payments" element={<CrmPaymentsPage />} />
          <Route path="feedback" element={<CrmFeedbackPage />} />
          <Route path="app-analytics" element={<CrmAppAnalyticsPage />} />
          <Route path="team" element={<CrmTeamPage />} />
          <Route path="settings" element={<CrmSettingsPage />} />
          <Route path="areas" element={<CrmAreasPage />} />
          <Route path="society-prospects" element={<CrmSocietyProspectsPage />} />
          <Route path="steal-deals" element={<CrmStealDealsPage />} />
          <Route path="deals" element={<CrmDealsPage />} />
          <Route path="rental-guide" element={<CrmRentalGuidePage />} />
          <Route path="rent-agreements" element={<CrmRentAgreementsPage />} />
          <Route path="society-leads" element={<CrmSocietyLeadsPage />} />
          <Route path="inventory-requests" element={<CrmInventoryRequestsPage />} />
          <Route path="staff" element={<CrmStaffPage />} />
          <Route path="inventory-heads" element={<Navigate to="/crm/staff" replace />} />
          <Route path="society-prospects/:id" element={<CrmSocietyProspectsPage />} />
        </Route>
        <Route
          path="/visits"
          element={
            <ProfileRoute>
              <Visits />
            </ProfileRoute>
          }
        />
        <Route
          path="/shortlists"
          element={
            <ProfileRoute>
              <Shortlists />
            </ProfileRoute>
          }
        />
        {/* Superseded by the owner app, which keeps the same tenants table. */}
        <Route path="/tenant-management" element={<Navigate to="/owners/tenants" replace />} />
        <Route
          path="/rent-management"
          element={
            <ProfileRoute>
              <RentManagement />
            </ProfileRoute>
          }
        />
        <Route path="/auth" element={<SupabaseLogin />} />
        <Route path="/login" element={<Navigate to="/auth" replace />} />
        <Route
          path="/profile"
          element={
            <ProfileRoute>
              <Profile />
            </ProfileRoute>
          }
        />
        <Route path="/broker" element={<Navigate to="/partners" replace />} />
        {/* Legacy routes → home or profile for now */}
        <Route path="/customer" element={<Navigate to="/profile" replace />} />
        <Route path={VIEW_AS_PATH} element={<SuperAdminViewAs />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}

const strip = (import.meta.env.BASE_URL || "/").replace(/\/$/, "");
const routerBasename = strip || "/";

export default function App() {
  return (
    <BrowserRouter basename={routerBasename === "/" ? undefined : routerBasename}>
      <ErrorBoundary>
        <AuthProvider>
          <LoginModalProvider>
            <VisitCartProvider>
              <SessionTrackerComponent />
            </VisitCartProvider>
          </LoginModalProvider>
        </AuthProvider>
      </ErrorBoundary>
    </BrowserRouter>
  );
}
