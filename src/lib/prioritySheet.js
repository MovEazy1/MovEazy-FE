/**
 * Priority closures as a sheet: one row per client, one column per fact, one
 * column per day (pages/crm/CrmPriorityPage.jsx, MovEazy-BE crm_priority_sheet.sql).
 *
 *   status   finer than the CRM's own. What was picked on the sheet
 *            (crm_clients.sheet_status) shows until something else in the CRM
 *            moves the client; then it is read from the CRM's status again.
 *   came in  Fresh = nobody from the team has reached them yet. The weeks count
 *            from the day the record arrived: 1 week = the last 7 days.
 *   flats    the Properties dropdown offers the hot picks of the client's BHK,
 *            in their city, nearest to their budget and area first.
 *   days     what the team did on each day, newest day first.
 */
import { flatCode, isFlat, listingIdIn, withCodes } from "./flatCodes";
import { supabase, isSupabaseConfigured } from "./supabase";
import { scoreMatch } from "./inventoryMatch";
import { flatPool, poolOf } from "./crmPriority";
import { outcomeLabel } from "./followUps";

async function rpc(fn, args) {
  if (!isSupabaseConfigured || !supabase) throw new Error("Not connected.");
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new Error(error.message || "Something went wrong.");
  return data;
}

/** Every row of a read, a page at a time (the API returns at most 1,000). */
async function readAll(build) {
  if (!isSupabaseConfigured || !supabase) return [];
  const out = [];
  for (;;) {
    const { data, error } = await build().range(out.length, out.length + 999);
    if (error) throw new Error(error.message);
    if (!data?.length) return out;
    out.push(...data);
  }
}

/* ── Calls ─────────────────────────────────────────────────────────────────── */

export const saveCells = (clientId, p) => rpc("crm_sheet_set", { p_client: clientId, p });
export const saveStatus = (clientId, status) => rpc("crm_sheet_status", { p_client: clientId, p_status: status });
export const sendFlats = (clientId, flats, token, agent) =>
  rpc("crm_sheet_send", { p_client: clientId, p_flats: flats, p_token: token, p_agent: agent || "" });
export const addClient = (p) => rpc("crm_sheet_add", { p });
export const assignClients = (ids, to) => rpc("crm_sheet_assign", { p_clients: ids, p_to: to });
export const fetchPeople = () => rpc("crm_sheet_people").then((r) => r ?? []);
/** { client id: phone } for the people named to see numbers on the sheet (sheet_numbers.sql); null for everyone else. */
export const fetchNumbers = () => rpc("crm_sheet_numbers");
export const setHotPick = (propertyId, on) => rpc("crm_hot_pick_set", { p_property: propertyId, p_on: on });
export const saveColumn = ({ id = null, label = "", remove = false }) =>
  rpc("crm_sheet_column_save", { p_id: id, p_label: label, p_remove: remove }).then((r) => r ?? []);
export const saveExtraCell = (clientId, columnId, value) =>
  rpc("crm_sheet_cell_set", { p_client: clientId, p_column: columnId, p_value: value });

/** The live flats of an executive's cities, without owners' names or numbers. */
export const fetchExecFlats = () => rpc("crm_exec_flats").then((r) => r ?? []);

export const fetchHotPicks = () =>
  readAll(() => supabase.from("crm_hot_picks").select("property_id,added_by,added_at").order("added_at", { ascending: false }).order("property_id"));
export const fetchColumns = () =>
  readAll(() => supabase.from("crm_sheet_columns").select("id,label").is("removed_at", null).order("sort").order("id"));
export const fetchExtraCells = () =>
  readAll(() => supabase.from("crm_sheet_cells").select("client_id,column_id,value").order("client_id").order("column_id"));

/** What happened since a moment, for everyone or one client. */
export const fetchDayRows = (since, clientId = "") =>
  readAll(() => {
    const q = supabase.from("crm_activities").select("id,client_id,actor_email,type,body,meta,created_at").gte("created_at", new Date(since).toISOString());
    return (clientId ? q.eq("client_id", clientId) : q).order("created_at", { ascending: false }).order("id");
  });

/* ── Status ────────────────────────────────────────────────────────────────── */

export const SHEET_STATUSES = [
  { id: "new", label: "New", bg: "#E8F0FE", fg: "#1A4FA0" },
  { id: "not_picked", label: "Not picked", bg: "#FCE8E6", fg: "#A5281B" },
  { id: "talked", label: "Talked", bg: "#FEF3D6", fg: "#80560A" },
  { id: "flats_shared", label: "Flats shared", bg: "#E0F2F1", fg: "#0B6353" },
  { id: "visit_booked", label: "Visit booked", bg: "#E6E0F8", fg: "#55389B" },
  { id: "visit_done", label: "Visit done", bg: "#D9CFF5", fg: "#46288F" },
  { id: "negotiating", label: "Negotiating", bg: "#FFE3CC", fg: "#8F4208" },
  { id: "token_paid", label: "Token paid", bg: "#CDECD3", fg: "#1B6B2E" },
  { id: "closed", label: "Closed", bg: "#1B6B2E", fg: "#FFFFFF", done: true },
  { id: "not_interested", label: "Not interested", bg: "#E5E9E8", fg: "#475854", done: true },
  { id: "found_elsewhere", label: "Found elsewhere", bg: "#E5E9E8", fg: "#475854", done: true },
];
const STATUS_BY = new Map(SHEET_STATUSES.map((s) => [s.id, s]));
export const statusOf = (id) => STATUS_BY.get(id) ?? SHEET_STATUSES[0];

export function sheetStatus(c) {
  if (c?.status === "closed_by_us") return "closed";
  if (c?.status === "closed_outside") return "found_elsewhere";
  if (c?.temperature === "ice") return "not_interested";
  if (c?.sheet_status) return c.sheet_status;
  if (c?.status === "visit_pending") return "visit_booked";
  if (c?.status === "shared") return "flats_shared";
  if (c?.status === "dnp" || c?.last_outcome === "not_picked" || c?.last_outcome === "busy") return "not_picked";
  if (c?.last_outcome) return "talked";
  return "new";
}
/** Closed, not interested and found elsewhere leave the main sheet. */
export const isDone = (c) => Boolean(statusOf(sheetStatus(c)).done);

/* ── When they came in ─────────────────────────────────────────────────────── */

const DAY = 864e5;
export function weekOf(createdAt, now = Date.now()) {
  const t = new Date(createdAt || 0).getTime();
  return t ? Math.max(1, Math.floor((now - t) / (7 * DAY)) + 1) : 99;
}
/** The filter a client falls under: "1".."4", or "older". */
export const weekBucket = (createdAt, now) => { const w = weekOf(createdAt, now); return w > 4 ? "older" : String(w); };
export const weekLabel = (w) => (w >= 99 ? "—" : w === 1 ? "1 week" : `${w} weeks`);
export const CAME_IN = [["1", "1 week"], ["2", "2 weeks"], ["3", "3 weeks"], ["4", "4 weeks"], ["older", "Older"]];

/* ── Reading what is typed ─────────────────────────────────────────────────── */

const money = (s) => {
  const m = /^(\d+(?:\.\d+)?)\s*(k|l|lakhs?|lac)?$/.exec(s);
  if (!m) return null;
  const n = Number(m[1]);
  if (!m[2]) return n < 1000 ? n * 1000 : n; // "25" is 25k: nobody's budget is 25 rupees
  return Math.round(n * (m[2] === "k" ? 1000 : 100000));
};
/**
 * "25k", "25,000", "20-25k", "1.2L" → { budget_min, budget_max }; "" clears
 * both; anything else → null (and the cell says so).
 */
export function parseBudget(text) {
  const s = String(text ?? "").toLowerCase().replace(/[₹,\s]|rs\.?/g, "").replace(/–|to/g, "-");
  if (!s) return { budget_min: "", budget_max: "" };
  const parts = s.split("-");
  if (parts.length > 2 || parts.some((p) => !p)) return null;
  // "20-25k": the unit is said once, for both.
  const unit = /(k|l|lakhs?|lac)$/.exec(parts[parts.length - 1])?.[0] ?? "";
  const nums = parts.map((p) => money(/[a-z]$/.test(p) ? p : p + (Number(p) < 1000 ? unit : "")));
  if (nums.some((n) => n == null || n < 1000 || n > 5_000_000)) return null;
  if (nums.length === 1) return { budget_min: "", budget_max: nums[0] };
  return nums[0] <= nums[1] ? { budget_min: nums[0], budget_max: nums[1] } : null;
}
export function budgetText({ min, max } = {}) {
  const k = (n) => `₹${Number(n).toLocaleString("en-IN")}`;
  if (min && max && Number(min) < Number(max)) return `${k(min)} – ${k(max)}`;
  return max ? k(max) : min ? `from ${k(min)}` : "";
}

/** The most they would pay: the top of their budget, or the one number they gave; 0 when not said. */
export const topBudget = ({ min, max } = {}) => Number(max) || Number(min) || 0;
export const BUDGETS = [15, 20, 25, 30, 35, 40, 45, 50, 60, 70, 80, 100].map((k) => [String(k * 1000), k === 100 ? "1L+" : `${k}k+`]);
/** Highest (or lowest) budget first; rows with no budget come last either way. */
export const byBudget = (low) => (a, b) => Number(!a.budget) - Number(!b.budget) || (low ? a.budget - b.budget : b.budget - a.budget);

/** "1 bhk", "2/3BHK", "1rk, 1 bhk", "villa" → the site's flat types; "" → []; not understood → null. */
export function parseFlatTypes(text) {
  const s = String(text ?? "").trim().toLowerCase();
  if (!s) return [];
  const out = [];
  let rest = s;
  const take = (re, name) => { if (re.test(rest)) { out.push(name); rest = rest.replace(re, " "); } };
  take(/room( in preoccupied flat)?/, "Room in Preoccupied flat");
  take(/villa/, "Villa");
  take(/(1\s*)?rk|studio/, "1 RK");
  for (const m of rest.matchAll(/\d+/g)) {
    const n = Number(m[0]);
    if (n < 1 || n > 9) return null;
    out.push(`${n} BHK`);
  }
  if (/[a-z]/.test(rest.replace(/bhk|and|or/g, ""))) return null;
  return out.length ? [...new Set(out)] : null;
}

/** "hsr, koramangala" → the list's own spelling where it knows the area, else as typed. */
export function parseAreas(text, known = []) {
  const by = new Map(known.map((a) => [a.toLowerCase(), a]));
  const out = String(text ?? "").split(/[,;\n]/).map((a) => a.trim().replace(/\s+/g, " ")).filter(Boolean).map((a) => by.get(a.toLowerCase()) ?? a);
  return [...new Set(out)];
}

/* ── Flats for a client ────────────────────────────────────────────────────── */

/** The client's own BHK pools ("1".."4"); [] when they haven't said. */
export const poolsOf = (flatTypes = []) => [...new Set(flatTypes.map(poolOf).filter(Boolean))];

/**
 * The hot picks to offer: their city, their BHK (every BHK when they haven't
 * said one), best fit first, the ones they already have last.
 */
export function hotFor({ flats, hot, city, flatTypes, req, sent = new Map() }) {
  const pools = poolsOf(flatTypes);
  return flats
    .filter((l) => hot.has(l.property_id) && l.status === "published" && (l.city || "Bengaluru") === (city || "Bengaluru")
      && (!pools.length || pools.includes(flatPool(l))))
    .map((l) => ({ l, score: scoreMatch(l, req).score, sentAt: sent.get(l.property_id) || 0 }))
    .sort((a, b) => Number(Boolean(a.sentAt)) - Number(Boolean(b.sentAt)) || b.score - a.score || new Date(b.l.created_at || 0) - new Date(a.l.created_at || 0));
}

/** Search every live flat of the city: area, BHK, rent, id or title; every word must be there. */
export function searchFlats({ flats, city, query, limit = 30 }) {
  const words = String(query || "").toLowerCase().replace(/(\d)\s*bhk/g, "$1bhk").split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const out = [];
  const ref = listingIdIn(query);
  for (const l of flats) {
    if (l.status !== "published" || (city && (l.city || "Bengaluru") !== city)) continue;
    const hay = `${l.property_id} ${flatCode(l)} ${l.area || ""} ${(l.flat_type || "").replace(/\s+/g, "")} ${l.flat_type || ""} ${l.title || ""} ${l.rent || ""} ${l.furnishing || ""}`.toLowerCase();
    if ((ref && isFlat(l, ref)) || words.every((w) => hay.includes(w))) out.push(l);
    if (out.length >= limit) break;
  }
  return out;
}

/** "1 BHK in HSR". */
export const flatName = (l) => [l?.flat_type || "Home", l?.area].filter(Boolean).join(" in ");

/** The WhatsApp: numbered flats, then one link with all of them. */
export function flatsMessage({ name, flats, link }) {
  const first = String(name || "").trim().split(/\s+/)[0];
  const hi = first ? `Hi ${first}` : "Hi";
  const line = (l) => `${flatName(l)}${Number(l.rent) > 0 ? ` - ₹${Number(l.rent).toLocaleString("en-IN")}` : ""}`;
  if (flats.length === 1) return `${hi}, here is a home for you:\n\n1. ${line(flats[0])}\n\nSee the photos and tell me if you like it:\n${link}`;
  return `${hi}, here are ${flats.length} homes for you:\n\n${flats.map((l, i) => `${i + 1}. ${line(l)}`).join("\n")}\n\nSee photos and like your favourites:\n${link}`;
}

/** The plain WhatsApp button, with no flats picked. */
export function helloMessage({ name, agent, areas = [], fresh }) {
  const first = String(name || "").trim().split(/\s+/)[0];
  const hi = first ? `Hi ${first}` : "Hi";
  if (!fresh) return `${hi}, this is ${agent} from MovEazy. Are you still looking for a home? I have a few new ones to share.`;
  return `${hi}, this is ${agent} from MovEazy. You were looking for a home${areas.length ? ` in ${areas.slice(0, 2).join(" / ")}` : ""}. Is now a good time to talk?`;
}

/* ── Day columns ───────────────────────────────────────────────────────────── */

export function dayKey(at) {
  const d = new Date(at);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
/** Today and the n-1 days before it, newest first: [{ key, label }]. */
export function dayColumns(n, now = Date.now()) {
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(now);
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() - i);
    return { key: dayKey(d), label: i === 0 ? "Today" : i === 1 ? "Yesterday" : d.toLocaleDateString("en-IN", { day: "numeric", month: "short" }) };
  });
}
/** Midnight at the start of the oldest of n days. */
export function daysSince(n, now = Date.now()) {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - (n - 1));
  return d;
}

// A broker partner's own calls and flats are logged with their email, under type "partner".
const byTeam = (a) => { const who = String(a.actor_email || "").trim(); return Boolean(who) && who !== "system" && a.type !== "partner"; };
const flatsIn = (a) => (Array.isArray(a.meta?.property_ids) ? a.meta.property_ids : a.type === "whatsapp" && a.meta?.property_id ? [a.meta.property_id] : []);

/** rows → Map(client → Map(day → rows, newest first)). */
export function groupDays(rows) {
  const out = new Map();
  for (const a of rows) {
    if (!out.has(a.client_id)) out.set(a.client_id, new Map());
    const days = out.get(a.client_id);
    const k = dayKey(a.created_at);
    if (!days.has(k)) days.set(k, []);
    days.get(k).push(a);
  }
  return out;
}

/** One day's cell: "Talked · 2 flats". Only what the team did; "" when nothing. */
export function dayText(rows = []) {
  const mine = rows.filter(byTeam);
  if (!mine.length) return "";
  const flats = new Set(mine.flatMap(flatsIn));
  const outcome = mine.find((a) => a.meta?.outcome)?.meta.outcome;
  const picked = mine.find((a) => a.meta?.sheet_status)?.meta.sheet_status;
  const parts = [];
  if (picked) parts.push(statusOf(picked).label);
  else if (outcome && !(outcome === "flats_shared" && flats.size)) parts.push(outcomeLabel(outcome));
  if (flats.size) parts.push(`${flats.size} flat${flats.size === 1 ? "" : "s"}`);
  if (!parts.length) {
    const has = (t) => mine.some((a) => a.type === t);
    if (has("call")) parts.push("Called");
    else if (has("visit")) parts.push("Visit set");
    else if (has("whatsapp")) parts.push("WhatsApp");
    else if (has("contacted")) parts.push("Contacted");
    else if (has("status")) parts.push("Status changed");
    else if (has("note")) parts.push("Note");
  }
  return parts.slice(0, 2).join(" · ");
}
export { byTeam, flatsIn };

/* ── Filters ───────────────────────────────────────────────────────────────── */

export const NO_FILTERS = { fresh: false, came: [], status: [], types: [], areas: [], budget: [], who: [], due: [], q: "" };
export const anyFilter = (f) => f.fresh || Boolean(f.q.trim()) || ["came", "status", "types", "areas", "budget", "who", "due"].some((k) => f[k].length);

/** A row passes when every group with something ticked has one of its ticks. */
export function passes(r, f) {
  if (f.fresh && !r.fresh) return false;
  if (f.came.length && !f.came.includes(r.came)) return false;
  if (f.status.length && !f.status.includes(r.status)) return false;
  if (f.types.length && !f.types.some((t) => (t === "none" ? !r.types.length : r.types.includes(t)))) return false;
  if (f.areas.length && !f.areas.some((a) => (a === "none" ? !r.areas.length : r.areas.includes(a)))) return false;
  // One pick: "25000" is a budget of 25k or more, "none" no budget said.
  if (f.budget.length && (f.budget[0] === "none" ? r.budget : !(r.budget >= Number(f.budget[0])))) return false;
  if (f.who.length && !f.who.includes(r.who || "none")) return false;
  if (f.due.length && !f.due.includes(r.due)) return false;
  const q = f.q.trim().toLowerCase();
  if (!q) return true;
  const digits = q.replace(/\D/g, "");
  return `${r.c.name || ""} ${r.areas.join(" ")} ${r.c.note || ""} ${withCodes(r.c.note)}`.toLowerCase().includes(q)
    || (digits.length >= 4 && String(r.phone || r.c.phone || "").replace(/\D/g, "").includes(digits));
}
