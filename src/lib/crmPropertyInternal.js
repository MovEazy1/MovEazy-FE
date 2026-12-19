/**
 * Where a flat came from, and who to ring about it.
 *
 * Internal only. Every read here goes to public.inventory_private or
 * public.crm_brokers, which anon holds no grant on at all and which are gated
 * row-by-row behind is_crm_staff() — see MovEazy-BE/supabase/crm_property_internal.sql
 * for why this is a separate table rather than columns on `inventory`.
 *
 * The database is the boundary that matters, not this file. But nothing in a
 * customer-facing path should import this module either: keeping it out of the
 * tenant bundle means a POC number is never on a page where a stray render
 * could put it on screen. The only importers are src/pages/crm/*.
 */
import { supabase, isSupabaseConfigured } from "./supabase";
import { normalizeIndianMobile } from "./mobile";
import { saveFlatChain } from "./brokerChain";
import { chainProblems } from "./brokerSplit";

/**
 * How the flat reached us.
 *
 * Deliberately not inventory.posted_by, which is a public column the property
 * card renders to tenants as "Owner / Broker / Tenant". The two are allowed to
 * disagree: a flat listed as the owner's often arrives through a broker, and
 * that is exactly the fact worth recording.
 */
export const PROPERTY_SOURCES = [
  { id: "owner", label: "Owner" },
  { id: "broker", label: "Broker" },
  { id: "tenant", label: "Tenant" },
];

export const BLANK_INTERNAL = {
  source: "owner",
  broker_id: "",
  poc_name: "",
  poc_phone: "",
  poc_email: "",
  poc_note: "",
  // Asked on every upload (crm_onboarding.sql). null = not answered yet.
  owner_onboarded: null,
  multi_unit: null,
  // The owner's own contact: the flat shows up in their owner app when they
  // sign in with this email (the mobile only when no email is given).
  owner_email: "",
  owner_phone: "",
  // The brokers between us and the owner, in order (lib/brokerSplit.js).
  // null = not loaded yet: a save then leaves them, and the source, alone.
  chain: null,
};

/** A new upload: through a broker unless somebody says otherwise. */
export const NEW_INTERNAL = { ...BLANK_INTERNAL, source: "broker", chain: [] };

/**
 * What "where it came from" still needs. Broker 1 for a flat through a broker;
 * who to ring for one straight from an owner or a tenant.
 */
export function missingSource(internal) {
  if (internal.source === "broker") {
    return internal.chain === null ? [] : internal.chain.length ? chainProblems(internal.chain) : ["Broker 1"];
  }
  const need = [];
  if (!clean(internal.poc_name)) need.push("Contact's name");
  if (!normalizeIndianMobile(internal.poc_phone)) need.push("Contact's mobile");
  return need;
}

/**
 * The tables aren't there yet.
 *
 * Told apart from a real failure so the form can say which file to run instead
 * of reporting a broken save on a listing that saved fine.
 */
export const isMissingInternalTable = (error) =>
  error?.code === "PGRST205" ||
  error?.code === "42P01" ||
  /could not find the table/i.test(error?.message || "") ||
  /relation .* does not exist/i.test(error?.message || "");

const clean = (v) => String(v ?? "").trim();

/**
 * Can this session save internal details at all?
 *
 * Asked once when the form opens, so the panel can say so before anyone types
 * a POC into it. Without this the only signal was a toast after publishing —
 * and a new listing's success screen replaced the form before the toast could
 * be seen, so a failed save looked exactly like a good one.
 *
 * "missing" is the migration not having been run; "denied" is a signed-in
 * account without CRM access. Both mean nothing typed here will be kept.
 */
export async function probeInternalTables() {
  if (!isSupabaseConfigured || !supabase) return "unconfigured";
  try {
    const { error } = await supabase
      .from("inventory_private")
      .select("property_id", { head: true, count: "exact" })
      .limit(1);
    if (!error) return "ok";
    if (isMissingInternalTable(error)) return "missing";
    return "denied";
  } catch {
    return "denied";
  }
}

/* ── Broker directory ─────────────────────────────────────────────────────── */

/** The dropdown: most recently used first, then alphabetical. */
export async function fetchBrokers() {
  if (!isSupabaseConfigured || !supabase) return [];
  const { data, error } = await supabase
    .from("crm_brokers")
    .select("id,name,phone,agency,email,notes,last_used_at,created_at")
    .order("last_used_at", { ascending: false, nullsFirst: false })
    .order("name", { ascending: true })
    .limit(500);
  if (error) {
    if (isMissingInternalTable(error)) return [];
    return [];
  }
  return data ?? [];
}

/**
 * Find this broker or create them.
 *
 * Matched on the normalised number, because that is the only field two agents
 * will type identically — "Ravi" and "Ravi Kumar" are one broker, and a
 * directory that holds both of those is what the dropdown exists to avoid. A
 * broker entered without a number can't be matched, so they are always new.
 */
export async function upsertBroker(broker, actorEmail = "") {
  if (!isSupabaseConfigured || !supabase) return null;
  const name = clean(broker?.name);
  if (!name) return null;
  const phone = normalizeIndianMobile(broker?.phone);

  if (phone) {
    const { data: found } = await supabase
      .from("crm_brokers")
      .select("id,name,phone,agency,email,notes")
      .eq("phone_norm", phone)
      .maybeSingle();
    if (found?.id) {
      // Fill in what was blank before; never overwrite what somebody already
      // recorded with this upload's guess at it.
      const patch = {};
      if (!clean(found.agency) && clean(broker?.agency)) patch.agency = clean(broker.agency);
      if (!clean(found.email) && clean(broker?.email)) patch.email = clean(broker.email);
      if (Object.keys(patch).length) {
        await supabase.from("crm_brokers").update(patch).eq("id", found.id);
      }
      await touchBroker(found.id);
      return { ...found, ...patch };
    }
  }

  const { data, error } = await supabase
    .from("crm_brokers")
    .insert({
      name,
      phone,
      agency: clean(broker?.agency),
      email: clean(broker?.email),
      notes: clean(broker?.notes),
      created_by: clean(actorEmail),
      last_used_at: new Date().toISOString(),
    })
    .select("id,name,phone,agency,email,notes")
    .single();
  if (error) {
    // Two uploads racing on the same new number: the index did its job, so
    // read back the row that won rather than failing the save.
    if (phone && /duplicate|unique/i.test(error.message || "")) {
      const { data: raced } = await supabase
        .from("crm_brokers")
        .select("id,name,phone,agency,email,notes")
        .eq("phone_norm", phone)
        .maybeSingle();
      if (raced?.id) return raced;
    }
    throw error;
  }
  return data;
}

/** Give a saved broker the number they were missing. Resolves to the broker. */
export async function setBrokerPhone(id, raw) {
  const phone = normalizeIndianMobile(raw);
  const { data, error } = await supabase
    .from("crm_brokers").update({ phone }).eq("id", id).select("id,name,phone,agency,email,notes").single();
  if (error) {
    throw /duplicate|unique/i.test(error.message || "") ? new Error("Another saved broker has this number. Pick them instead.") : error;
  }
  return data;
}

/** Keeps the dropdown ordered by who is actually being used. */
export async function touchBroker(id) {
  if (!id || !isSupabaseConfigured || !supabase) return;
  try {
    await supabase.from("crm_brokers").update({ last_used_at: new Date().toISOString() }).eq("id", id);
  } catch { /* ordering is a convenience, not worth failing an upload over */ }
}

/* ── Per-listing internal details ─────────────────────────────────────────── */

const BASE_COLS = "property_id,source,broker_id,poc_name,poc_phone,poc_email,poc_note,updated_at";
const OWNER_COLS = "owner_onboarded,multi_unit,owner_email,owner_phone";

export async function fetchInternal(propertyId) {
  if (!propertyId || !isSupabaseConfigured || !supabase) return null;
  let { data, error } = await supabase
    .from("inventory_private").select(`${BASE_COLS},${OWNER_COLS}`).eq("property_id", propertyId).maybeSingle();
  // Before crm_onboarding.sql: the rest still loads.
  if (error) ({ data, error } = await supabase.from("inventory_private").select(BASE_COLS).eq("property_id", propertyId).maybeSingle());
  if (error) return null;
  return data ?? null;
}

/** Every listing's internal row, for the Properties table. */
export async function fetchInternalMap(propertyIds = []) {
  const ids = [...new Set(propertyIds.filter(Boolean))];
  if (!ids.length || !isSupabaseConfigured || !supabase) return {};
  const out = {};
  // PostgREST puts the filter in the URL, so a few hundred listings would
  // otherwise build a request long enough for the gateway to reject.
  const CHUNK = 200;
  for (let i = 0; i < ids.length; i += CHUNK) {
    const { data, error } = await supabase
      .from("inventory_private")
      .select("property_id,source,broker_id,poc_name,poc_phone,poc_email,poc_note")
      .in("property_id", ids.slice(i, i + CHUNK));
    if (error) return out;
    for (const row of data ?? []) out[row.property_id] = row;
  }
  return out;
}

/**
 * Write the internal details for one listing.
 *
 * Upsert on property_id: a listing has one set of these, and an agent editing
 * a property is correcting what is there rather than adding a second record.
 */
export async function saveInternal(propertyId, details, actorEmail = "") {
  if (!propertyId) return { ok: false, error: new Error("No property id") };
  if (!isSupabaseConfigured || !supabase) return { ok: false, error: new Error("Supabase is not configured") };

  const source = PROPERTY_SOURCES.some((s) => s.id === details?.source) ? details.source : "owner";
  const row = {
    property_id: propertyId,
    source,
    // A broker id only means something when the flat came via a broker.
    // Keeping one from a source that was later changed would leave a listing
    // marked "owner" pointing at an agency.
    broker_id: (source === "broker" && details?.chain?.[0]?.broker_id) || null,
    poc_name: clean(details?.poc_name),
    poc_phone: clean(details?.poc_phone),
    poc_email: clean(details?.poc_email),
    poc_note: clean(details?.poc_note),
    owner_onboarded: details?.owner_onboarded === true,
    multi_unit: details?.multi_unit === true,
    owner_email: clean(details?.owner_email).toLowerCase(),
    owner_phone: clean(details?.owner_phone),
    updated_at: new Date().toISOString(),
    created_by: clean(actorEmail),
  };
  // The brokers couldn't be read: leave what is saved as it is.
  const chain = details?.chain ?? null;
  if (chain === null) {
    delete row.source;
    delete row.broker_id;
  }

  try {
    let { error } = await supabase
      .from("inventory_private")
      .upsert(row, { onConflict: "property_id" });
    // Before crm_onboarding.sql has run, save what the table does have.
    if (error && /owner_onboarded|multi_unit|owner_email|owner_phone/.test(error.message || "")) {
      const { owner_onboarded: _a, multi_unit: _b, owner_email: _c, owner_phone: _d, ...rest } = row;
      ({ error } = await supabase.from("inventory_private").upsert(rest, { onConflict: "property_id" }));
    }
    if (error) throw error;
    if (chain !== null) await saveFlatChain(propertyId, source === "broker" ? chain.filter((b) => b.broker_id) : []);
    if (row.broker_id) await touchBroker(row.broker_id);
    return { ok: true };
  } catch (error) {
    return { ok: false, error, missingTable: isMissingInternalTable(error) };
  }
}

/** True once there is anything here worth showing an agent. */
export function hasInternalDetail(row) {
  if (!row) return false;
  return Boolean(
    clean(row.poc_name) || clean(row.poc_phone) || clean(row.poc_email) ||
    clean(row.poc_note) || row.broker_id || row.chain?.length || clean(row.owner_email) || clean(row.owner_phone) ||
    row.owner_onboarded === true || row.multi_unit === true,
  );
}

/* ── Owners and buildings (crm_onboarding.sql) ───────────────────────────── */

async function crmRpc(fn, args) {
  if (!isSupabaseConfigured || !supabase) throw new Error("Supabase is not configured");
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw error;
  return data;
}
/** Every building, for the form's picker. */
export const fetchBuildingOptions = () => crmRpc("crm_building_options").then((r) => r ?? []);
/** Create (no id) or update a building, with its owner's contact. Resolves to { id, code }. */
export const saveCrmBuilding = (patch) => crmRpc("crm_building_save", { p: patch });
/** Put a flat in a building (or out of it, with null), optionally with its house number. */
export const setCrmFlatBuilding = (propertyId, buildingId, floor = null, unitNo = null) =>
  crmRpc("crm_set_flat_building", { p_property: propertyId, p_building: buildingId || null, p_floor: floor, p_unit_no: unitNo });
/** One building for the editor: its details and every flat in it, in order. */
export const fetchCrmBuilding = (id) => crmRpc("crm_building_detail", { p_building: id });
/** How many flats the building has in all, booked ones included (null: count the listed flats). */
export const fetchCrmBuildingTotal = (id) => crmRpc("crm_building_total_flats", { p_building: id, p_total: null });
/** Set it ("" clears it). Resolves to the count. */
export const setCrmBuildingTotal = (id, total) => crmRpc("crm_building_total_flats", { p_building: id, p_total: String(total ?? "") });
/** Call Caretaker: the building's caretaker and property manager, and what tenants did on its QR page (building_call_desk.sql). */
export const fetchCrmCallDesk = (id) => crmRpc("crm_building_call_desk", { p_building: id, p_patch: null });
/** Save { caretaker_name, caretaker_phone, manager_name, manager_phone } ("" clears one). */
export const saveCrmCallDesk = (id, patch) => crmRpc("crm_building_call_desk", { p_building: id, p_patch: patch });
/** The team's tenants for a building (building_tenant_tracks.sql): { enabled, tracks, reasons }. */
export const fetchTenantTracks = (id) => crmRpc("crm_tenant_tracks", { p_building: id });
/** Add a tenant or update their card: { phone, name, property_ids, note, visit, liked, liked_status, reasons }. Resolves to the card. */
export const saveTenantTrack = (id, card) => crmRpc("crm_tenant_track_save", { p_building: id, p: card });
/** Take a typed reason off the list everywhere (cards keep it). */
export const removeTenantReason = (reasonId) => crmRpc("crm_tenant_reason_remove", { p_id: reasonId });
/** A building's tenants page: { building, tenants: [{ phone, name, last_at, track, qr }], reasons, flats }. */
export const fetchBuildingTenants = (id) => crmRpc("crm_building_tenants", { p_building: id });
/** The CRM home's bar: buildings that track tenants, with { tenants, due }. */
export const fetchTrackedBuildings = () => crmRpc("crm_tracked_buildings", {}).then((r) => r ?? []);
/** Put flats in a building with house number, floor and order: [{ property_id, unit_no, floor_number, unit_order }]. */
export const setBuildingUnits = (buildingId, units) => crmRpc("crm_building_set_units", { p_building: buildingId, p_units: units });
/** A partner's storefront QR (only their flats), made on first ask. */
export const fetchPartnerStorefront = (userId) => crmRpc("crm_partner_storefront", { p_user: userId });
/** Who a listing is linked to now: { owner, partner, building }. */
export const fetchPropertyLinks = (propertyId) => crmRpc("crm_property_links", { p_property: propertyId });

export function sourceLabel(id) {
  return PROPERTY_SOURCES.find((s) => s.id === id)?.label ?? "Owner";
}

/**
 * What we open WhatsApp with, to the POC, about one flat.
 *
 * No rent and no tenant details: this goes to whoever holds the keys, and the
 * only thing an agent ever needs to open with is which flat they mean.
 */
export function pocMessage({ pocName, propertyId, title, area } = {}) {
  const who = clean(pocName).split(/\s+/)[0];
  const what = [clean(title), clean(area)].filter(Boolean).join(", ") || clean(propertyId);
  return [
    `Hi${who ? ` ${who}` : ""}, this is MovEazy.`,
    "",
    `About ${what}${propertyId && what !== propertyId ? ` (${propertyId})` : ""} —`,
  ].join("\n");
}
