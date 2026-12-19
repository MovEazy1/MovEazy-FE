/**
 * Staff activity (MovEazy-BE crm_staff_watch.sql).
 *
 *   logNumber / logPage / openSession  what the database can't see by itself:
 *                  a number shown or called, a page opened, the CRM opened on a
 *                  device. The database decides who is logged.
 *   fetchMyAccess  'ok' | 'restricted' | 'none', for the CRM's door
 *   the rest       the super admin's panel (CrmStaffPage.jsx)
 */
import { supabase, isSupabaseConfigured } from "./supabase";
import { isViewingAs } from "./viewAsState";
import { logView } from "./inventoryHeads";

const ready = () => isSupabaseConfigured && supabase;

async function rpc(name, args = {}) {
  if (!ready()) throw new Error("Not connected.");
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw new Error(error.message || "Something went wrong.");
  return data;
}
/** Fire and forget: never in the way of the work. */
const quiet = (name, args) => { if (ready() && !isViewingAs()) rpc(name, args).catch((e) => console.warn(`[crm] ${name}: ${e.message}`)); };

export const logNumber = (kind, phone) =>
  quiet("crm_log_number", { p_kind: kind, p_phone: String(phone || ""), p_page: typeof window === "undefined" ? "" : window.location.pathname });
export const logPage = (path, label) => logView("view_page", "page", path, label);

/** "Chrome on Windows", from the browser's own description of itself. */
export function deviceName(ua = "") {
  const os = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows"
    : /Mac OS X|Macintosh/.test(ua) ? "Mac" : /CrOS/.test(ua) ? "Chromebook" : /Linux/.test(ua) ? "Linux" : "an unknown device";
  const app = /Edg(e|A|iOS)?\//.test(ua) ? "Edge" : /OPR\/|Opera/.test(ua) ? "Opera" : /SamsungBrowser/.test(ua) ? "Samsung Internet"
    : /Firefox|FxiOS/.test(ua) ? "Firefox" : /Chrome|CriOS/.test(ua) ? "Chrome" : /Safari/.test(ua) ? "Safari" : "A browser";
  return `${app} on ${os}`;
}

const DEVICE_KEY = "mz_crm_device";
function deviceId() {
  try {
    let id = localStorage.getItem(DEVICE_KEY);
    if (!id) { id = crypto.randomUUID(); localStorage.setItem(DEVICE_KEY, id); }
    return id;
  } catch { return ""; }
}

/** The CRM opened here: the device, and roughly where (Vercel's guess, no permission asked). */
export async function openSession() {
  const id = deviceId();
  if (!id || !ready() || isViewingAs()) return;
  const geo = await fetch("/api/geo", { headers: { accept: "application/json" } }).then((r) => (r.ok ? r.json() : {}), () => ({})).catch(() => ({}));
  quiet("crm_staff_session", { p_device: id, p_agent: deviceName(navigator.userAgent), p_place: geo.city || geo.region || geo.country || "" });
}

export const fetchMyAccess = () => rpc("crm_my_access");

/* ── The super admin's panel ───────────────────────────────────────────────── */

export const fetchStaffSummary = (from, to) => rpc("crm_staff_summary", { p_from: from, p_to: to });
export const restrictStaff = (email, reason) => rpc("crm_staff_restrict", { p_email: email, p_reason: reason || "" });
export const reactivateStaff = (email) => rpc("crm_staff_reactivate", { p_email: email });
export const warningSeen = (id) => rpc("crm_staff_warning_seen", { p_id: id });
export const saveLimits = (hour, day) => rpc("crm_staff_limits_save", { p_hour: hour, p_day: day });

/** How many warnings nobody has looked at, for the rail. 0 when it can't be read. */
export async function countWarnings() {
  if (!ready()) return 0;
  const { count, error } = await supabase.from("crm_staff_warnings").select("id", { count: "exact", head: true }).is("seen_at", null);
  return error ? 0 : count ?? 0;
}
