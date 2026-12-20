/**
 * Every CRM section, in the desktop rail's order — and the phone's Home grid
 * and top-bar titles. `scope` hides a section from whoever lacks it.
 * `head` marks the sections a City Inventory Head may open (every other one is
 * hidden and redirected); `exec` the same for a Calling executive;
 * `superOnly` is for the super admin alone.
 */
import {
  BarChart3, Bell, BookOpen, Briefcase, ClipboardList, PackageSearch, Flame, MessagesSquare, CalendarClock, Target, Building2, CalendarCheck, CalendarHeart, Columns3, CreditCard, Eye, FileSignature, House, Inbox, Landmark,
  Map as MapIcon, MapPin, MessageCircle, QrCode, ScanLine, Settings, ShieldCheck, Smartphone, Star, UserPlus, Users, Wallet, Wrench,
} from "lucide-react";
import { SCOPES } from "../../lib/adminScopes";

export const RAIL = [
  // The day's calls: every active client, due by date or by 2 days without contact.
  { to: "/crm/follow-ups", code: "FU", label: "Follow-ups", icon: CalendarClock, group: "Tenants", exec: true },
  { to: "/crm/clients", code: "CL", label: "Clients", icon: Users, group: "Tenants" },
  // Every client still looking, as a sheet: filters, hot picks to send, one column per day.
  { to: "/crm/priority", code: "PC", label: "Priority closures", icon: Target, group: "Tenants", head: true, exec: true },
  // Before Pipeline: it is the tab with work waiting on somebody, and a queue
  // nobody walks past is a queue nobody clears.
  { to: "/crm/notifications", code: "NF", label: "Notifications", icon: Bell, group: "Tenants", head: true },
  { to: "/crm/pipeline", code: "PI", label: "Pipeline", icon: Columns3, group: "Tenants" },
  // Who opened which property, and how it went for them — every property.
  { to: "/crm/tenant-views", code: "TV", label: "Tenant views", icon: Eye, group: "Tenants" },
  { to: "/crm/properties", code: "PR", label: "Properties", icon: Building2, group: "Flats", head: true },
  // Flats marked numbers sent on WhatsApp, read by AI, waiting for a person to publish.
  { to: "/crm/whatsapp", code: "WA", label: "WhatsApp inbox", icon: MessageCircle, group: "Flats", badge: "whatsapp" },
  // The one list of areas every picker shows (tenants, owners, partners, CRM).
  { to: "/crm/areas", code: "AR", label: "Areas", icon: MapPin, group: "Flats" },
  { to: "/crm/brokers", code: "BR", label: "Brokers", icon: Briefcase, group: "Partners", head: true },
  // Tenants partner brokers brought — theirs, never in Clients.
  { to: "/crm/broker-leads", code: "BL", label: "Broker leads", icon: UserPlus, group: "Partners" },
  // Partners' To-Let poster scans: top brokers, hotspot areas, the map.
  { to: "/crm/qr-scans", code: "QS", label: "QR scans", icon: ScanLine, group: "Partners" },
  // Flats asked of partners for a need (often a Priority client's), and what each partner answered.
  { to: "/crm/inventory-requests", code: "IR", label: "Inventory requests", icon: PackageSearch, scope: SCOPES.PARTNERS_MANAGE, group: "Partners", head: true },
  // Brokers asking for MovEazy leads: check payments, pick and give.
  { to: "/crm/lead-requests", code: "LR", label: "Lead requests", icon: Inbox, scope: SCOPES.PARTNERS_MANAGE, group: "Partners" },
  // Owners' buildings with a QR: assign the partner, work the visit requests.
  { to: "/crm/owner-qr", code: "QR", label: "Owner QR", icon: QrCode, group: "Flats" },
  { to: "/crm/societies", code: "SO", label: "Societies", icon: Landmark, scope: SCOPES.PROPERTIES_WRITE, group: "Flats" },
  // Gated societies around HSR the team is bringing on: the map, the people to call, the brochures.
  // What /find shows tenants: this week's Steal Deals (see, add, take out) and the Deal of the Day.
  { to: "/crm/steal-deals", code: "SD", label: "Steal Deals", icon: Flame, group: "Flats", head: true },
  { to: "/crm/deals", code: "DD", label: "Deal of the Day", icon: CalendarHeart, group: "Flats", head: true },
  // moveazy.co.in/rental-guide: choke points, jammed roads, metro dates, tip text (rental_guide.sql).
  { to: "/crm/rental-guide", code: "RG", label: "Rental guide", icon: BookOpen, group: "Flats" },
  // Rent-agreement requests, the local vendors, per-city price and renewals.
  { to: "/crm/rent-agreements", code: "RA", label: "Rent agreements", icon: FileSignature, group: "Flats" },
  // Tenants who asked for flats in a live society, and the partner working each.
  { to: "/crm/society-leads", code: "SL", label: "Society leads", icon: MessagesSquare, group: "Tenants" },
  { to: "/crm/society-prospects", code: "SP", label: "Society prospects", icon: MapIcon, group: "Flats" },
  // The owner app's queue: repairs, service bookings, designer calls, owners.
  { to: "/crm/ops", code: "IO", label: "Inventory Ops", icon: Wrench, group: "Flats" },
  { to: "/crm/visits", code: "VS", label: "Visits", icon: CalendarCheck, group: "Tenants", exec: true },
  { to: "/crm/payments", code: "PY", label: "Payments", icon: Wallet, group: "Tenants" },
  // What closed clients said on their moved-in page, and the ₹1,000 referral payouts (moved_in.sql).
  { to: "/crm/feedback", code: "FB", label: "Feedback", icon: Star, group: "Tenants" },
  // Partners and owners in their apps: time spent, last sign-in, every button pressed.
  { to: "/crm/app-analytics", code: "AN", label: "App analytics", icon: BarChart3, scope: SCOPES.ANALYTICS_READ, group: "Partners" },
  // What every person in the CRM did, warnings, and Restrict (crm_staff_watch.sql).
  { to: "/crm/staff", code: "SA", label: "Staff activity", icon: ClipboardList, superOnly: true, group: "Admin", badge: "staff" },
  { to: "/crm/team", code: "TM", label: "Team", icon: ShieldCheck, scope: SCOPES.ROLES_WRITE, group: "Admin" },
  { to: "/crm/settings", code: "ST", label: "Settings", icon: Settings, group: "Admin", head: true },
];

/** The phone's own screens: on its bottom bar, and on Home's grid. */
export const PHONE_ONLY = [
  { to: "/crm/home", label: "Home", icon: House },
  { to: "/crm/partner-payments", label: "Partner payments", icon: CreditCard, group: "Partners" },
  { to: "/crm/partner-usage", label: "Partner usage", icon: Smartphone, group: "Partners" },
];

/** The phone's bottom bar. */
export const PHONE_TABS = [
  { to: "/crm/home", label: "Home", icon: House },
  { to: "/crm/partner-payments", label: "Payments", icon: CreditCard },
  { to: "/crm/notifications", label: "Alerts", icon: Bell, badge: true },
  { to: "/crm/partner-usage", label: "Partners", icon: Smartphone },
  { to: "/crm/clients", label: "Clients", icon: Users },
];

/** A City Inventory Head's bottom bar on a phone: their own sections. */
export const HEAD_PHONE_TABS = [
  { to: "/crm/priority", label: "Priority", icon: Target },
  { to: "/crm/properties", label: "Flats", icon: Building2 },
  { to: "/crm/steal-deals", label: "Deals", icon: Flame },
  { to: "/crm/inventory-requests", label: "Requests", icon: PackageSearch },
  { to: "/crm/brokers", label: "Partners", icon: Briefcase },
  { to: "/crm/notifications", label: "Alerts", icon: Bell, badge: true },
];

/** A Calling executive's bottom bar on a phone. */
export const EXEC_PHONE_TABS = [
  { to: "/crm/priority", label: "My clients", icon: Target },
  { to: "/crm/follow-ups", label: "Follow-ups", icon: CalendarClock },
  { to: "/crm/visits", label: "Visits", icon: CalendarCheck },
];

export const GROUPS = ["Tenants", "Partners", "Flats", "Admin"];

/** Screens that aren't sections of their own, for the phone's title. */
const SUBPAGES = [
  { to: "/crm/buildings", label: "Building" },
  { to: "/crm/properties/new", label: "New property" },
];

/** The section a path belongs to — longest match, so /crm/partner-usage/x is Partner usage. */
export function sectionFor(pathname) {
  const all = [...PHONE_ONLY, ...RAIL, ...SUBPAGES];
  return all
    .filter((s) => pathname === s.to || pathname.startsWith(`${s.to}/`))
    .sort((a, b) => b.to.length - a.to.length)[0] ?? null;
}

/** Paths a City Inventory Head may open that aren't on their rail (a Priority client's Record, a flat's form). */
export const HEAD_EXTRA = ["/crm/clients"];

/** May this person see this section? (Rail, phone grid and the route guard.) */
export function sectionAllowed(s, access) {
  if (!s) return true;
  if (s.superOnly && access.role !== "super_admin") return false;
  if (s.scope && !access.has(s.scope)) return false;
  if (access.role === "city_inventory_head" && !s.head) return false;
  if (access.role === "calling_executive" && !s.exec) return false;
  return true;
}

/** The route guard: may an executive open this path? */
export const execMayOpen = (pathname) => RAIL.some((s) => s.exec && (pathname === s.to || pathname.startsWith(`${s.to}/`)));

/** The route guard: may a head open this path? */
export function headMayOpen(pathname) {
  if (HEAD_EXTRA.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return true;
  return RAIL.some((s) => s.head && (pathname === s.to || pathname.startsWith(`${s.to}/`)));
}
