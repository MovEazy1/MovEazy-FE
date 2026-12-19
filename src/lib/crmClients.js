/**
 * CRM data access: clients, their requirement overrides, activity and shortlists.
 *
 * Reads are defensive — a table that hasn't been migrated yet resolves to an
 * empty list rather than throwing, so one missing migration can't blank the
 * whole workspace. Writes are not: if a write fails the caller must know.
 */
import { saveDealSplit } from "./brokerChain";
import { supabase, isSupabaseConfigured } from "./supabase";
import { normalizeIndianMobile } from "./mobile";

/* ── Vocabulary ───────────────────────────────────────────────────────────── */

/** The funnel. Set by hand from the CRM — never inferred after the backfill. */
export const STATUSES = [
  { id: "fresh",          label: "Fresh lead",        hint: "No contact made yet" },
  { id: "dnp",            label: "DNP",               hint: "Did not pick" },
  { id: "shared",         label: "Flats shared",      hint: "Matches sent, waiting on them" },
  { id: "need_inventory", label: "More inventory",    hint: "Nothing we have fits" },
  { id: "visit_pending",  label: "1 visit + pending", hint: "Booked, more still to book" },
  { id: "closed_by_us",   label: "Closed by us",      hint: "Moved into a MovEazy flat" },
  { id: "closed_outside", label: "Closed outside",    hint: "Found a home elsewhere" },
];

export const STATUS_IDS = STATUSES.map((s) => s.id);
export const CLOSED_STATUSES = ["closed_by_us", "closed_outside"];
export const statusLabel = (id) => STATUSES.find((s) => s.id === id)?.label ?? id ?? "—";

/** The human read on a client. Never computed — blank until someone decides. */
/** Reads as one thermometer, warm to cool. Darkened for a white ground. */
export const TEMPERATURES = [
  { id: "fire", label: "Fire", color: "#CC3F28", hint: "Closing this week" },
  { id: "hot",  label: "Hot",  color: "#B0740F", hint: "Engaged, date still soft" },
  { id: "cold", label: "Cold", color: "#2E7F99", hint: "Real requirement, no urgency" },
  { id: "ice",  label: "Ice",  color: "#8FA5A0", hint: "Dormant or unreachable" },
];
export const tempColor = (id) => TEMPERATURES.find((t) => t.id === id)?.color ?? "#3C5A54";
export const tempLabel = (id) => TEMPERATURES.find((t) => t.id === id)?.label ?? "Unset";

/* ── Lead types (lead_types.sql) ─────────────────────────────────────────── */

export const LEAD_TYPES = [
  { id: "active", label: "Active", hint: "Filled in what they need, booked a visit, liked a flat or asked if one is free" },
  { id: "probable", label: "Probable", hint: "Gave a number and only browsed — out of the daily work until they act" },
  { id: "dormant", label: "Dormant", hint: "Marked dormant by the team" },
];
/** A client's lead type; rows from before lead_types.sql are Active. */
export const leadTypeOf = (c) => c?.lead_type || "active";

/** The team marks a client Dormant, or brings them back. */
export async function setLeadType(clientId, type) {
  requireDb();
  const { data, error } = await supabase.rpc("crm_lead_type_set", { p_client: clientId, p_type: type });
  if (error) throw error;
  return data;
}

/* ── Reads ────────────────────────────────────────────────────────────────── */

/**
 * Every row, a page at a time. The API hands back at most 1,000 rows per
 * request whatever .limit() asks for, so one request quietly drops the rest:
 * past 1,000 activities, older calls fell off and contacted leads slid back
 * under Fresh. Pages are read in order until one comes back empty or `max`.
 */
async function safeSelectAll(table, columns, shape = (q) => q, max = 20000) {
  if (!isSupabaseConfigured || !supabase) return [];
  const out = [];
  try {
    while (out.length < max) {
      const { data, error } = await shape(supabase.from(table).select(columns)).range(out.length, Math.min(out.length + 1000, max) - 1);
      if (error) {
        console.warn(`[crm] ${table}: ${error.message}`);
        return out;
      }
      if (!data?.length) break;
      out.push(...data);
    }
  } catch (e) {
    console.warn(`[crm] ${table} threw: ${e?.message}`);
  }
  return out;
}

async function safeSelect(table, columns, shape = (q) => q) {
  if (!isSupabaseConfigured || !supabase) return [];
  try {
    const { data, error } = await shape(supabase.from(table).select(columns));
    if (error) {
      console.warn(`[crm] ${table}: ${error.message}`);
      return [];
    }
    return data ?? [];
  } catch (e) {
    console.warn(`[crm] ${table} threw: ${e?.message}`);
    return [];
  }
}

export const fetchClients = () =>
  safeSelectAll(
    "crm_clients",
    "id,user_id,name,phone,email,source,status,temperature,note,note_by,note_at,dnp_count," +
      "assigned_to,next_follow_up_at,tags,closed_property_id,closed_rent,closed_reason,closed_at," +
      "brokerage_amount,brokerage_total,expected_credit_date,payment_status,payment_marked_by,payment_marked_at," +
      "payment_approved_by,payment_approved_at,created_at,updated_at,via,via_broker," +
      // The next step (crm_follow_ups.sql).
      "follow_up_note,follow_up_by,follow_up_set_at,last_outcome,last_outcome_at,no_answer_streak," +
      // Active / Probable / Dormant, and what they asked to be told about (lead_types.sql).
      "lead_type,lead_type_at,lead_type_by,interests," +
      // The city they search in, and where they are now (multi_city.sql).
      "city,current_city," +
      // Who referred them and their ₹1,000 off (moved_in.sql).
      "referred_by,referral_discount," +
      // The Priority closures sheet's own (crm_priority_sheet.sql).
      "sheet_status,sheet_office,sheet_visit_at,sheet_visit_meta",
    // MovEazy's own leads, plus tenants from a partner's QR poster (via = 'qr',
    // partner_qr_leads.sql), which both MovEazy and the broker follow up. Any
    // other number that first came through a partner broker is theirs
    // (crm_clients.attributed_to) and lives under Broker leads only.
    (q) => q.or("attributed_to.eq.moveazy,via.eq.qr").order("updated_at", { ascending: false }).order("id"),
  );

/** user_id → partner name, for the QR mark on clients from a partner's poster. */
export async function fetchPartnerNames() {
  if (!isSupabaseConfigured || !supabase) return new Map();
  const { data, error } = await supabase.from("broker_partners").select("user_id,name");
  return error ? new Map() : new Map((data ?? []).map((p) => [p.user_id, p.name]));
}

export const fetchClientRequirements = () =>
  safeSelectAll(
    "crm_client_requirements",
    "client_id,localities,budget_min,budget_max,flat_types,furnishing,must_haves,deal_breakers,occupants,move_in,min_score,updated_by,updated_at",
    (q) => q.order("client_id"),
  );

export const fetchEngagement = () =>
  safeSelectAll("user_engagement", "user_id,session_count,total_seconds,longest_seconds,last_seen_at", (q) => q.order("user_id"));

/**
 * Every answer the client gave themselves in the "Find My Flat" wizard, read
 * straight from public.user_requirements rather than the CRM's own
 * requirement override, since these are facts about the client, not
 * something an agent edits. One bulk read for every account, same shape as
 * fetchEngagement above — the full row costs the same one read as a few
 * columns did, so there's no reason to keep trimming it as more of the
 * wizard's answers become worth showing.
 */
export const fetchClientOwnAnswers = () => safeSelectAll("user_requirements", "*", (q) => q.order("user_id"));

/**
 * Every property a client has swiped on themselves — from the first five
 * matches, a curated shortlist, or a WhatsApp link — read on demand for
 * whichever client is open, the same way fetchActivities is scoped to one
 * client rather than pulling every reaction on the platform.
 */
export const fetchClientListingReactions = (userId) =>
  safeSelect("listing_reactions", "property_id,reaction,updated_at", (q) => q.eq("user_id", userId));

export const fetchShortlists = () =>
  safeSelectAll(
    "crm_shortlists",
    "id,client_id,property_id,status,score_at_share,shared_by,shared_at,created_at,"
      + "share_token,opened_at,last_opened_at,open_count,curated_share_id,reacted_at",
    (q) => q.order("created_at", { ascending: false }).order("id"),
  );

export const fetchActivities = (clientId) =>
  safeSelect("crm_activities", "id,client_id,actor_email,type,body,meta,created_at", (q) =>
    q.eq("client_id", clientId).order("created_at", { ascending: false }).limit(200),
  );

/**
 * Recent activity across every client, newest first.
 *
 * actor_email and type are what split it in two: an empty actor is the client
 * doing something on the site, a staff email with a contact type is us
 * reaching out. The Fresh / Contacted tabs are built from exactly that split.
 */
export const fetchLastTouch = () =>
  safeSelectAll("crm_activities", "client_id,actor_email,type,created_at", (q) =>
    q.order("created_at", { ascending: false }).order("id"),
  );

/**
 * Phone-first leads' own progress — the only record of what someone who has
 * not signed up did on the site. Through the staff view, which runs as the
 * caller so lead_intake's staff-only policy still applies.
 */
export const fetchLeadActivity = () =>
  safeSelectAll("crm_lead_intake", "crm_client_id,step,completed,prefs,created_at,updated_at", (q) =>
    q.not("crm_client_id", "is", null).order("updated_at", { ascending: false }).order("crm_client_id"),
  );

/** "Mark as contacted": a staff activity, so it records who and when. */
export const markContacted = (clientId, { actorEmail = "" } = {}) =>
  logActivity(clientId, { type: "contacted", body: "Marked as contacted", actorEmail });

/* ── Writes ───────────────────────────────────────────────────────────────── */

function requireDb() {
  if (!isSupabaseConfigured || !supabase) throw new Error("Supabase is not configured.");
}

export async function logActivity(clientId, { type = "note", body = "", meta = {}, actorEmail = "" }) {
  requireDb();
  const { error } = await supabase.from("crm_activities").insert({
    client_id: clientId,
    actor_email: actorEmail,
    type,
    body: String(body || "").slice(0, 4000),
    meta,
  });
  if (error) throw error;
}

async function patchClient(clientId, patch) {
  requireDb();
  const { data, error } = await supabase
    .from("crm_clients")
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq("id", clientId)
    .select()
    .single();
  if (error) throw error;
  return data;
}

/**
 * Move a client through the funnel.
 *
 * Two side effects that would otherwise be forgotten every time:
 *  - DNP increments its own counter, so "DNP ×3" is real rather than a note.
 *  - Either closed status stamps closed_at and mirrors the outcome onto
 *    user_profiles, so the public site stops nudging someone who has moved.
 */
export async function setClientStatus(
  client,
  status,
  { actorEmail = "", reason = "", propertyId = "", rent = null, total = null, shares = null, creditDate = "" } = {},
) {
  const patch = { status };
  if (status === "dnp") patch.dnp_count = (client.dnp_count ?? 0) + 1;
  if (CLOSED_STATUSES.includes(status)) {
    patch.closed_at = new Date().toISOString();
    patch.closed_reason = reason || "";
    if (propertyId) patch.closed_property_id = propertyId;
    if (rent != null) patch.closed_rent = rent;
  }
  if (status === "closed_by_us") {
    // Landing here starts the money clock, so the deal shows up on the payments
    // list straight away rather than only once someone remembers to add it.
    patch.expected_credit_date = creditDate || null;
    if (client.payment_status !== "approved") patch.payment_status = "awaited";
  }

  let updated = await patchClient(client.id, patch);
  if (status === "closed_by_us") {
    // The total, and each broker's part of it (none given: the flat's own brokers).
    // The client is closed by now, so a failure is reported, not thrown.
    try {
      updated = { ...updated, ...(await saveDealSplit(client.id, total, shares)) };
    } catch (e) {
      updated = { ...updated, split_error: `Closed, but the brokerage wasn't saved: ${e?.message || "unknown error"}. Set it on Payments.` };
    }
  }

  if (client.user_id) {
    const searchStatus = CLOSED_STATUSES.includes(status) ? status : "searching";
    const { error } = await supabase
      .from("user_profiles")
      .update({
        search_status: searchStatus,
        search_closed_at: CLOSED_STATUSES.includes(status) ? new Date().toISOString() : null,
        search_closed_reason: CLOSED_STATUSES.includes(status) ? reason || "" : "",
      })
      .eq("id", client.user_id);
    // A profile that refuses the write must not lose the CRM change — surface it
    // in the console and carry on; the CRM row is the one that matters here.
    if (error) console.warn(`[crm] profile search_status: ${error.message}`);
  }

  await logActivity(client.id, {
    type: "status",
    body: `${statusLabel(client.status)} → ${statusLabel(status)}${reason ? ` · ${reason}` : ""}`,
    actorEmail,
  });
  return updated;
}

export async function setClientTemperature(client, temperature, { actorEmail = "" } = {}) {
  const updated = await patchClient(client.id, { temperature: temperature || null });
  await logActivity(client.id, {
    type: "temperature",
    body: `${tempLabel(client.temperature)} → ${tempLabel(temperature)}`,
    actorEmail,
  });
  return updated;
}

/** The pinned brief. Rewritten in place; every version lands in the timeline. */
export async function setClientNote(client, note, { actorEmail = "" } = {}) {
  const trimmed = String(note || "").slice(0, 4000);
  const updated = await patchClient(client.id, {
    note: trimmed,
    note_by: actorEmail,
    note_at: new Date().toISOString(),
  });
  await logActivity(client.id, { type: "note", body: trimmed, actorEmail });
  return updated;
}

export async function setClientFields(clientId, patch) {
  return patchClient(clientId, patch);
}

export async function createClient(fields, { actorEmail = "" } = {}) {
  requireDb();
  const { data, error } = await supabase
    .from("crm_clients")
    .insert({
      name: String(fields.name || "").trim(),
      phone: String(fields.phone || "").trim(),
      email: String(fields.email || "").trim().toLowerCase(),
      source: fields.source || "manual",
      status: fields.status || "fresh",
      assigned_to: fields.assigned_to || actorEmail,
    })
    .select()
    .single();
  if (error) throw error;
  await logActivity(data.id, { type: "system", body: "Client added to the CRM", actorEmail });
  return data;
}

export async function deleteClient(clientId) {
  requireDb();
  const { error } = await supabase.from("crm_clients").delete().eq("id", clientId);
  if (error) throw error;
}

/**
 * Bring in anyone who has signed up (and, if they got that far, saved
 * preferences) but has no CRM row yet — the manual stand-in for a live sync,
 * for an account on Supabase's free plan where a DB trigger or a polling job
 * would just be more billed reads for the same result. A click costs exactly
 * two reads (every seeker profile, every saved requirement) no matter how
 * many thousands of accounts exist, and one write per client actually new —
 * nothing is touched for someone already in the CRM, so it never clobbers an
 * agent's own edits to a requirement override.
 */
export async function syncClientsFromSignups({ actorEmail = "" } = {}) {
  requireDb();
  const [{ data: profiles, error: profilesErr }, { data: reqs, error: reqsErr }, existing] = await Promise.all([
    supabase.from("user_profiles").select("id,name,email,phone").in("role", ["customer", "tenant"]),
    supabase.from("user_requirements").select("user_id,localities,budget_min,budget_max,flat_types,must_haves,deal_breakers,occupants"),
    fetchClients(),
  ]);
  if (profilesErr) throw profilesErr;
  if (reqsErr) throw reqsErr;

  const knownUserIds = new Set(existing.filter((c) => c.user_id).map((c) => c.user_id));
  const reqByUser = new Map((reqs || []).map((r) => [r.user_id, r]));
  // A number makes a lead; a sign-in alone does not. Accounts without a
  // valid mobile stay out of the CRM until they add one — at which point the
  // crm_lead_from_profile_phone trigger brings them in by itself.
  const toCreate = (profiles || []).filter(
    (p) => p.id && !knownUserIds.has(p.id) && normalizeIndianMobile(p.phone),
  );

  let created = 0;
  const failures = [];
  for (const p of toCreate) {
    try {
      const { data, error } = await supabase
        .from("crm_clients")
        .insert({
          user_id: p.id,
          name: p.name || (p.email ? p.email.split("@")[0] : "") || p.phone || "Unnamed",
          phone: normalizeIndianMobile(p.phone),
          email: String(p.email || "").toLowerCase(),
          source: "signup",
          status: "fresh",
          assigned_to: actorEmail,
        })
        .select("id")
        .maybeSingle();
      if (error) throw error;
      // No row back: a partner who hasn't searched for a flat — not a lead
      // (crm_partners_not_leads.sql).
      if (!data) continue;

      const req = reqByUser.get(p.id);
      if (req) {
        await supabase.from("crm_client_requirements").upsert(
          {
            client_id: data.id,
            localities: req.localities ?? [],
            budget_min: req.budget_min ?? null,
            budget_max: req.budget_max ?? null,
            flat_types: req.flat_types ?? [],
            must_haves: req.must_haves ?? [],
            deal_breakers: req.deal_breakers ?? [],
            occupants: req.occupants ?? [],
            min_score: 60,
            updated_by: actorEmail,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "client_id" },
        );
      }

      await supabase.from("crm_activities").insert({
        client_id: data.id,
        actor_email: actorEmail,
        type: "system",
        body: req ? "Synced from signup, with saved preferences" : "Synced from signup",
      });
      created += 1;
    } catch (e) {
      failures.push(`${p.email || p.phone || p.id}: ${e?.message || "could not be added"}`);
    }
  }

  return { scanned: (profiles || []).length, created, failures };
}

/* ── Requirement override ─────────────────────────────────────────────────── */

/**
 * Save the CRM's view of what a client wants. Deliberately a separate row from
 * public.user_requirements: the client's own answers are never overwritten, so
 * "she says ₹48k but will go to ₹52k" can be true here without lying in her app.
 */
export async function saveClientRequirement(clientId, req, { actorEmail = "" } = {}) {
  requireDb();
  const row = {
    client_id: clientId,
    localities: req.localities ?? [],
    budget_min: req.budget_min ?? null,
    budget_max: req.budget_max ?? null,
    flat_types: req.flat_types ?? [],
    furnishing: req.furnishing ?? "",
    must_haves: req.must_haves ?? [],
    deal_breakers: req.deal_breakers ?? [],
    occupants: req.occupants ?? [],
    move_in: req.move_in ?? "",
    min_score: req.min_score ?? 60,
    office_radius_km: req.office_radius_km ?? 8,
    updated_by: actorEmail,
    updated_at: new Date().toISOString(),
  };
  const { data, error } = await supabase
    .from("crm_client_requirements")
    .upsert(row, { onConflict: "client_id" })
    .select()
    .single();
  if (error) throw error;
  return data;
}

/** Put the override back to whatever the client themselves last told us. */
export async function resetClientRequirement(clientId, userId, { actorEmail = "" } = {}) {
  requireDb();
  let source = {};
  if (userId) {
    const { data } = await supabase
      .from("user_requirements")
      .select("localities,budget_min,budget_max,flat_types,must_haves,deal_breakers,occupants")
      .eq("user_id", userId)
      .maybeSingle();
    source = data ?? {};
  }
  return saveClientRequirement(
    clientId,
    {
      localities: source.localities ?? [],
      budget_min: source.budget_min ?? null,
      budget_max: source.budget_max ?? null,
      flat_types: source.flat_types ?? [],
      must_haves: source.must_haves ?? [],
      deal_breakers: source.deal_breakers ?? [],
      occupants: source.occupants ?? [],
      furnishing: "",
      move_in: "",
      min_score: 60,
    },
    { actorEmail },
  );
}

/* ── Shortlists ───────────────────────────────────────────────────────────── */

export async function upsertShortlist(clientId, propertyId, patch = {}) {
  requireDb();
  const { data, error } = await supabase
    .from("crm_shortlists")
    .upsert({ client_id: clientId, property_id: propertyId, ...patch }, { onConflict: "client_id,property_id" })
    .select()
    .single();
  if (error) throw error;
  return data;
}

/* ── Passes: an agent's "not for them" while curating (lib/curation.js) ──── */

export const fetchClientPasses = (clientId) =>
  safeSelect("crm_client_passes", "property_id,passed_by,passed_at", (q) => q.eq("client_id", clientId));

export async function passFlat(clientId, propertyId, { actorEmail = "" } = {}) {
  requireDb();
  const { error } = await supabase.from("crm_client_passes")
    .upsert({ client_id: clientId, property_id: propertyId, passed_by: actorEmail, passed_at: new Date().toISOString() },
      { onConflict: "client_id,property_id" });
  if (error) throw error;
}

export async function unpassFlat(clientId, propertyId) {
  requireDb();
  const { error } = await supabase.from("crm_client_passes").delete().eq("client_id", clientId).eq("property_id", propertyId);
  if (error) throw error;
}

export async function removeShortlist(clientId, propertyId) {
  requireDb();
  const { error } = await supabase
    .from("crm_shortlists")
    .delete()
    .eq("client_id", clientId)
    .eq("property_id", propertyId);
  if (error) throw error;
}

/**
 * Record what a client replied on WhatsApp.
 *
 * Written to public.listing_reactions as well as the shortlist, so a reply an
 * agent typed in teaches the same recommendation engine as a tap in the client's
 * own app. Requires the client to have signed up — an offline lead has no
 * auth user to attach a reaction to, so that half is skipped.
 */
export async function recordClientReaction(client, propertyId, reaction, { actorEmail = "" } = {}) {
  requireDb();
  await upsertShortlist(client.id, propertyId, { status: reaction === "like" ? "liked" : reaction === "dislike" ? "disliked" : "okay" });

  if (client.user_id) {
    const { error } = await supabase.from("listing_reactions").upsert(
      {
        user_id: client.user_id,
        property_id: propertyId,
        reaction,
        recorded_by: actorEmail,
        source: "crm",
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id,property_id" },
    );
    if (error) console.warn(`[crm] listing_reactions: ${error.message}`);
  }

  await logActivity(client.id, {
    type: "shortlist",
    body: `Replied ${reaction} on ${propertyId}`,
    meta: { property_id: propertyId, reaction },
    actorEmail,
  });
}

/** Move a client to the city they now search in (multi_city.sql; logged on their record). */
export async function setClientCity(clientId, city) {
  if (!isSupabaseConfigured || !supabase) throw new Error("Supabase is not configured.");
  const { data, error } = await supabase.rpc("crm_client_set_city", { p_client: clientId, p_city: city });
  if (error) throw error;
  return data;
}
