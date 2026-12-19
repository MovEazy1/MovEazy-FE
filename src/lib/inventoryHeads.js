/**
 * City Inventory Head and inventory requests (MovEazy-BE city_inventory_head.sql).
 *
 *   logView           a record opened / a call or WhatsApp tapped. The database
 *                     writes it only for a head, once per 10 minutes per record.
 *   requests          CRM: ask partners for flats for a need; partner app: see
 *                     and answer them (the partner never sees the client).
 *   heads / activity  the super admin's tab.
 */
import { supabase, isSupabaseConfigured } from "./supabase";
import { PARTNER_ORIGIN } from "./partnerPlans";

const ready = () => isSupabaseConfigured && supabase;

/** Only a head's views are logged; the CRM shell switches this on for them, so nobody else sends a request. */
let logging = false;
export const setViewLogging = (on) => { logging = Boolean(on); };

/** Fire and forget: never throws, never waits. */
export function logView(kind, entity, id, label = "", detail = {}) {
  if (!logging || !ready() || !id) return;
  supabase.rpc("crm_log_view", { p_kind: kind, p_entity: entity, p_id: String(id), p_label: String(label || "").slice(0, 200), p_detail: detail })
    .then(({ error }) => { if (error && !/does not exist|schema cache/i.test(error.message)) console.warn(`[crm] log: ${error.message}`); });
}

async function rpc(name, args) {
  if (!ready()) throw new Error("Supabase is not configured.");
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw new Error(error.message || "Something went wrong.");
  return data;
}

/* ── CRM ─────────────────────────────────────────────────────────────────── */

export const fetchRequestPartners = (city, areas = []) =>
  rpc("crm_inventory_request_partners", { p_city: city, p_areas: areas }).then((r) => r ?? []);

export const fetchInventoryRequests = (city = null) =>
  rpc("crm_inventory_requests", { p_city: city || null, p_limit: 300 }).then((r) => r ?? []);

export function createInventoryRequest({ city, clientId = null, areas = [], flatTypes = [], budgetMin = null, budgetMax = null, moveIn = null, furnishing = "", note = "", partners = [] }) {
  return rpc("crm_inventory_request_create", {
    p_city: city, p_client: clientId, p_areas: areas, p_flat_types: flatTypes,
    p_budget_min: budgetMin ? Math.round(Number(budgetMin)) : null, p_budget_max: budgetMax ? Math.round(Number(budgetMax)) : null,
    p_move_in: moveIn || null, p_furnishing: furnishing || "", p_note: note || "", p_partners: partners,
  });
}

export const markRequestWhatsApp = (requestId, partnerId) =>
  rpc("crm_inventory_request_whatsapp", { p_request: requestId, p_partner: partnerId }).catch(() => {});

export const closeInventoryRequest = (requestId, reopen = false) =>
  rpc("crm_inventory_request_close", { p_request: requestId, p_reopen: reopen });

/* ── Partner app ─────────────────────────────────────────────────────────── */

export const fetchMyInventoryRequests = () => rpc("partner_inventory_requests", {}).then((r) => r ?? []);
export const answerNoFlat = (requestId) => rpc("partner_inventory_request_respond", { p_request: requestId, p_response: "none" });
export const linkFlatToRequest = (requestId, propertyId) =>
  rpc("partner_inventory_request_link", { p_request: requestId, p_property: propertyId });

/* ── Super admin ─────────────────────────────────────────────────────────── */

export const fetchInventoryHeads = () => rpc("crm_inventory_heads", {}).then((r) => r ?? []);

/** One head's log between two days (inclusive), newest first, up to 3,000 lines. */
export async function fetchHeadActivity(email, fromDay, toDay) {
  if (!ready()) return [];
  const from = new Date(`${fromDay}T00:00:00+05:30`).toISOString();
  const to = new Date(new Date(`${toDay}T00:00:00+05:30`).getTime() + 86400000).toISOString();
  const rows = [];
  while (rows.length < 3000) {
    const { data, error } = await supabase.from("crm_staff_activity").select("id,at,actor,city,kind,entity,entity_id,label,detail")
      .ilike("actor", email).gte("at", from).lt("at", to).order("at", { ascending: false })
      .range(rows.length, rows.length + 999);
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return rows;
}

/* ── Words ───────────────────────────────────────────────────────────────── */

/** Every kind the log writes, grouped for the tab's filter and counts. */
export const ACTIVITY_KINDS = {
  flat_added: { label: "Flat added", group: "flats" },
  flat_edited: { label: "Flat edited", group: "flats" },
  deal_set: { label: "Deal set", group: "flats" },
  deal_removed: { label: "Deal removed", group: "flats" },
  request_sent: { label: "Request sent", group: "requests" },
  request_whatsapp: { label: "Request on WhatsApp", group: "requests" },
  request_closed: { label: "Request closed", group: "requests" },
  request_reopened: { label: "Request reopened", group: "requests" },
  flat_shared: { label: "Flat shared", group: "shared" },
  flat_picked: { label: "Flat picked", group: "shared" },
  flat_reaction: { label: "Client reaction", group: "shared" },
  client_action: { label: "Action / note", group: "actions" },
  client_updated: { label: "Client changed", group: "actions" },
  requirement_edited: { label: "Requirement edited", group: "actions" },
  priority_added: { label: "Added to Priority", group: "actions" },
  hot_pick_added: { label: "Marked a hot pick", group: "flats" },
  hot_pick_removed: { label: "Unmarked a hot pick", group: "flats" },
  priority_removed: { label: "Removed from Priority", group: "actions" },
  partner_updated: { label: "Partner changed", group: "partners" },
  partner_premium: { label: "Partner Premium", group: "partners" },
  view_client: { label: "Opened client", group: "views" },
  view_partner: { label: "Opened partner", group: "views" },
  view_flat: { label: "Opened flat", group: "views" },
  view_request: { label: "Opened request", group: "views" },
  call_client: { label: "Called client", group: "actions" },
  whatsapp_client: { label: "WhatsApp to client", group: "actions" },
  call_partner: { label: "Called partner", group: "partners" },
  whatsapp_partner: { label: "WhatsApp to partner", group: "partners" },
};

export const ACTIVITY_GROUPS = [
  ["flats", "Flats"], ["requests", "Requests"], ["shared", "Shared"], ["actions", "Client actions"], ["partners", "Partners"], ["views", "Views"],
];

export const kindLabel = (k) => ACTIVITY_KINDS[k]?.label ?? k.replace(/_/g, " ");
export const kindGroup = (k) => ACTIVITY_KINDS[k]?.group ?? "actions";

/** Counts per group over some rows. */
export function countByGroup(rows) {
  const out = Object.fromEntries(ACTIVITY_GROUPS.map(([g]) => [g, 0]));
  for (const r of rows ?? []) out[kindGroup(r.kind)] = (out[kindGroup(r.kind)] ?? 0) + 1;
  return out;
}

const FIELD_WORDS = {
  rent: "Rent", deposit: "Deposit", maintenance: "Maintenance", flat_type: "Type", bedrooms: "Bedrooms", bathrooms: "Bathrooms",
  furnishing: "Furnishing", area: "Area", city: "City", full_address: "Address", available_from: "Available from", status: "Status",
  is_verified: "Verified", title: "Title", description: "Description", floor_number: "Floor", total_floors: "Total floors",
  amenities: "Amenities", occupants_allowed: "Tenants", gender_pref: "Gender", sold_out_at: "Sold out", phone: "Phone",
  poster_name: "Poster", photos: "Photos", temperature: "Temperature", note: "Note", next_follow_up_at: "Next follow-up",
  assigned_to: "Assigned to", tags: "Tags", name: "Name", localities: "Areas", budget_min: "Budget from", budget_max: "Budget up to",
  flat_types: "Types", move_in: "Move-in", must_haves: "Must-haves", deal_breakers: "Deal-breakers", occupants: "Occupants",
  alt_phone: "Second phone", agency: "Agency", extra_cities: "Extra cities",
};

const show = (v) => {
  if (v == null || v === "") return "—";
  if (Array.isArray(v)) return v.length ? v.join(", ") : "—";
  if (typeof v === "boolean") return v ? "yes" : "no";
  if (typeof v === "object") return JSON.stringify(v);
  const s = String(v);
  if (/^\d{4}-\d{2}-\d{2}T/.test(s)) return new Date(s).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  return s.length > 80 ? `${s.slice(0, 80)}…` : s;
};

/** "Rent: 35000 → 34000 · Status: draft → published", or the action's own words. */
export function describeDetail(row) {
  const d = row?.detail ?? {};
  switch (row?.kind) {
    case "client_action": return [d.type && String(d.type).replace(/_/g, " "), d.body].filter(Boolean).join(": ");
    case "flat_shared": case "flat_picked": return [d.flat, d.property_id].filter(Boolean).join(" — ");
    case "flat_reaction": return `${d.property_id}: ${show(d.status?.[0])} → ${show(d.status?.[1])}`;
    case "request_sent": return `${d.partners ?? 0} partner${d.partners === 1 ? "" : "s"}${d.client_name ? ` · for ${d.client_name}` : ""}`;
    case "deal_set": case "deal_removed": return d.kind === "day" ? `Deal of the Day ${d.day ?? ""} (${d.type ?? ""})` : `Steal Deals, week of ${d.week ?? ""}`;
    case "partner_premium": return [d.tier, d.ends_at && `until ${show(d.ends_at)}`].filter(Boolean).join(" ");
    case "flat_added": return d.status ? `Status: ${d.status}` : "";
    default: break;
  }
  const pairs = Object.entries(d).filter(([, v]) => Array.isArray(v) && v.length === 2);
  return pairs.map(([k, [a, b]]) => `${FIELD_WORDS[k] ?? k}: ${show(a)} → ${show(b)}`).join(" · ");
}

/** The message a partner gets on WhatsApp for a request (no client details). */
export function requestWhatsAppText(req, partnerName = "") {
  const hi = partnerName ? `Hi ${partnerName.split(" ")[0]},` : "Hi,";
  return [
    `${hi} MovEazy needs a flat:`,
    req.line || "",
    req.note ? `Note: ${req.note}` : "",
    "If you have one, tap \"Add a flat for this\" under Requests in your MovEazy Partners app (or reply here). If not, tap \"Don't have one\".",
    `${PARTNER_ORIGIN}/requests`,
  ].filter(Boolean).join("\n");
}
