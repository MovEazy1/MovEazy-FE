/**
 * One link for the whole shortlist.
 *
 * Sending 23 properties as 23 tracked links produced a WhatsApp message nobody
 * reads and a set the recipient can't feel the shape of. A curated share is the
 * set: one row in crm_curated_shares, one opaque token, one link. The person who
 * opens it swipes through the homes the same way they swiped their first five,
 * and every swipe is written back against their CRM record.
 *
 * The recipient is signed out when they tap a WhatsApp link, so the three reads
 * and writes here all go through security-definer functions that take the token
 * and can only touch the one client and property set it names. Nothing on this
 * path needs an account — booking a visit does, and that gate lives where it
 * always has.
 */
import { supabase, isSupabaseConfigured, keepaliveRpc } from "./supabase";
import { generateShareToken } from "./crmSettings";
import { linkVisitor } from "./tenantViews";
import { takePageData } from "./pageData";
import { trackPixel } from "./metaPixel";


/** Where a curated link points. Attributed like every other share we send. */
export function curatedLink(token) {
  if (!token) return "";
  const origin =
    typeof window !== "undefined" && window.location?.origin
      ? window.location.origin
      : "https://www.moveazy.co.in";
  const q = new URLSearchParams({
    utm_source: "crm",
    utm_medium: "whatsapp",
    utm_campaign: "curated_share",
  });
  return `${origin}/curated/${encodeURIComponent(token)}?${q.toString()}`;
}

/**
 * Record the set an agent just sent, and hand back the link for it.
 *
 * A fresh row per send rather than one row updated in place: "the 23 I sent on
 * Tuesday" and "the 6 I sent this morning" are different things to follow up on,
 * and an old link a client is still working through must keep working.
 */
export async function createCuratedShare({
  clientId,
  propertyIds = [],
  sharedBy = "",
  agentName = "",
}) {
  if (!isSupabaseConfigured || !supabase) throw new Error("Supabase is not configured.");
  const ids = [...new Set(propertyIds.map((id) => String(id || "").trim()).filter(Boolean))];
  if (!clientId || ids.length === 0) throw new Error("Nothing to share.");

  const token = generateShareToken();
  const { data, error } = await supabase
    .from("crm_curated_shares")
    .insert({
      client_id: clientId,
      token,
      property_ids: ids,
      shared_by: sharedBy,
      agent_name: agentName,
    })
    .select()
    .single();
  if (error) throw error;
  return { ...data, link: curatedLink(token) };
}

/**
 * The "Curate list" screen's tray, kept on the client before it's sent: one
 * draft per client, updated in place as the agent works. → the row, with link.
 */
export async function saveCuratedDraft({ id = "", clientId, propertyIds = [], sharedBy = "", agentName = "" }) {
  if (!isSupabaseConfigured || !supabase) throw new Error("Supabase is not configured.");
  const ids = [...new Set(propertyIds.map((x) => String(x || "").trim()).filter(Boolean))];
  if (!clientId || ids.length === 0) throw new Error("Add at least one flat first.");
  const q = id
    ? supabase.from("crm_curated_shares")
      .update({ property_ids: ids, shared_by: sharedBy, agent_name: agentName, updated_at: new Date().toISOString() })
      .eq("id", id).eq("status", "draft")
    : supabase.from("crm_curated_shares").insert({
      client_id: clientId, token: generateShareToken(), property_ids: ids,
      shared_by: sharedBy, agent_name: agentName, status: "draft",
    });
  const { data, error } = await q.select().single();
  if (error) throw error;
  return { ...data, link: curatedLink(data.token) };
}

/** A draft goes out: from now on its link is the one the client has. */
export async function markCuratedSent(id) {
  if (!isSupabaseConfigured || !supabase) throw new Error("Supabase is not configured.");
  const now = new Date().toISOString();
  const { data, error } = await supabase.from("crm_curated_shares")
    .update({ status: "sent", sent_at: now, updated_at: now }).eq("id", id).select().single();
  if (error) throw error;
  return { ...data, link: curatedLink(data.token) };
}

/**
 * Lists made for anyone in the last `days` days — sent or draft — with the
 * client's name, for pre-selecting a new client's list. Never throws.
 */
export async function fetchRecentCuratedShares(days = 30) {
  if (!isSupabaseConfigured || !supabase) return [];
  const since = new Date(Date.now() - days * 864e5).toISOString();
  const { data, error } = await supabase
    .from("crm_curated_shares")
    .select("id,client_id,property_ids,shared_by,agent_name,created_at,status,crm_clients(name)")
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(300);
  if (error) {
    console.warn(`[crm] recent curated shares: ${error.message}`);
    return [];
  }
  return (data ?? []).map(({ crm_clients: c, ...row }) => ({ ...row, client_name: c?.name || "" }));
}

/** Every curated batch sent to one client, newest first. Never throws. */
export async function fetchCuratedShares(clientId) {
  if (!isSupabaseConfigured || !supabase || !clientId) return [];
  const { data, error } = await supabase
    .from("crm_curated_shares")
    .select("id,client_id,token,property_ids,shared_by,agent_name,created_at,opened_at,last_opened_at,open_count,status,sent_at")
    .eq("client_id", clientId)
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) {
    console.warn(`[crm] crm_curated_shares: ${error.message}`);
    return [];
  }
  return data ?? [];
}

const EMPTY = { ok: false, propertyIds: [], reactions: {}, visits: {}, clientName: "", agentName: "", token: "" };
const asMap = (v) => (v && typeof v === "object" ? v : {});

function shape(row, fallbackToken = "") {
  if (!row || row.ok !== true) return { ...EMPTY };
  const token = row.token || fallbackToken;
  return {
    ok: true,
    token,
    clientName: String(row.client_name || ""),
    agentName: String(row.agent_name || ""),
    sharedAt: row.shared_at || "",
    propertyIds: Array.isArray(row.property_ids) ? row.property_ids.map(String) : [],
    // An answer this phone hasn't managed to save yet is still their answer.
    reactions: { ...asMap(row.reactions), ...Object.fromEntries(Object.entries(pendingFor(token)).map(([id, r]) => [id, STATUS_OF[r]])) },
    visits: asMap(row.visits), // { property_id: { slot_at, status: requested | booked | partner | done } }
    visitHelpAt: row.visit_help_at || "",
    moreAskedAt: row.more_asked_at || "",
  };
}

/**
 * Open a curated link. Counts the open, and returns the batch plus whatever the
 * client has already said about each home — so a session they abandoned halfway
 * resumes where it stopped rather than starting from the first card again.
 */
export async function openCuratedShare(token) {
  if (!isSupabaseConfigured || !supabase || !token) return { ...EMPTY };
  linkVisitor(token); // this phone's opens are that client's tenant views
  // Opened from the link, the edge has made this open for the person, and read
  // the homes too (api/share.js teamListRead): taken instead of asking again.
  const early = takePageData(`curated_share_open:${token}`);
  if (early?.open) return { ...shape(early.open, token), ...(Array.isArray(early.rows) ? { rows: early.rows } : {}) };
  try {
    const { data, error } = await supabase.rpc("curated_share_open", { token });
    if (error) {
      console.warn(`[curated] open: ${error.message}`);
      return { ...EMPTY };
    }
    return shape(data, token);
  } catch (e) {
    console.warn(`[curated] open threw: ${e?.message}`);
    return { ...EMPTY };
  }
}

/* ── Their answers, never lost ───────────────────────────────────────────────
 * A like or dislike is kept on the phone until the server says it has it. It
 * used to be sent once and forgotten: a bad signal, or the chat reopened right
 * after the tap, and the CRM never heard. It is tried again a few times, when
 * the phone is back online, and the next time the link is opened (the server
 * treats the same answer twice as one).
 */
const PENDING_KEY = "mz_curated_pending";
const STATUS_OF = { like: "liked", dislike: "disliked" };
const RETRY_MS = [1500, 5000, 15000, 45000];
let pendingMem = null; // where storage is blocked, for as long as the page is open

function readPending() {
  if (pendingMem) return pendingMem;
  try { return JSON.parse(localStorage.getItem(PENDING_KEY) || "{}") || {}; } catch { return {}; }
}
function writePending(all) {
  try { localStorage.setItem(PENDING_KEY, JSON.stringify(all)); pendingMem = null; } catch { pendingMem = all; }
}
function pendingFor(token) { return asMap(readPending()[token]); }
/** Saved (or refused for good) — unless they changed their mind while it was on its way. */
function settle(token, id, reaction) {
  const all = readPending();
  if (all[token]?.[id] !== reaction) return;
  delete all[token][id];
  if (!Object.keys(all[token]).length) delete all[token];
  writePending(all);
}

const sending = new Map(); // token → the run in progress
const timers = new Map();

async function sendPending(token) {
  for (;;) {
    const next = Object.entries(pendingFor(token))[0];
    if (!next) return true;
    const [id, reaction] = next;
    try {
      const r = await keepaliveRpc("curated_share_react", { token, p_property_id: id, p_reaction: reaction });
      if (r?.ok !== true) console.warn(`[curated] ${id} refused`);
      settle(token, id, reaction);
    } catch (e) {
      console.warn(`[curated] react: ${e?.message}`);
      return false;
    }
  }
}

/** Send what is waiting for this list. → true once nothing is. One run at a time, in order. */
export function flushCuratedAnswers(token, attempt = 0) {
  if (!token || !isSupabaseConfigured) return Promise.resolve(false);
  if (sending.has(token)) return sending.get(token);
  clearTimeout(timers.get(token));
  const run = sendPending(token).then((ok) => {
    sending.delete(token);
    if (!ok && attempt < RETRY_MS.length) timers.set(token, setTimeout(() => flushCuratedAnswers(token, attempt + 1), RETRY_MS[attempt]));
    return ok;
  });
  sending.set(token, run);
  return run;
}

/** 'like' or 'dislike' on one flat. Kept first, then sent. → true when the server has it. */
export function answerCurated(token, propertyId, reaction) {
  const id = String(propertyId || "");
  if (!token || !id || !STATUS_OF[reaction]) return Promise.resolve(false);
  const all = readPending();
  writePending({ ...all, [token]: { ...asMap(all[token]), [id]: reaction } });
  return flushCuratedAnswers(token);
}

/* ── Visits ──────────────────────────────────────────────────────────────── */
/** Book (or move) a visit at an offered time, signed in. → { slot_at, status }. Throws with words for the customer. */
export async function bookCuratedVisit(token, propertyId, slotAt) {
  if (!isSupabaseConfigured || !supabase) throw new Error("Not connected.");
  const { data, error } = await supabase.rpc("curated_share_visit", { token, p_property_id: String(propertyId), p_slot: slotAt });
  if (error) {
    console.warn(`[curated] visit: ${error.message}`);
    // 22023 and 42501 are written for the customer (crm_curated_shares.sql); anything else is ours.
    throw new Error(["22023", "42501"].includes(error.code) ? error.message : "Couldn't book that visit. Please try again.");
  }
  trackPixel("Schedule", { content_ids: [String(propertyId)], content_type: "home_listing" });
  return data;
}

/** "Ask MovEazy to arrange my visits" ('visits') or "Ask for more flats" ('more'): the team is alerted. → true when saved. */
export async function askCurated(token, kind) {
  for (const wait of [0, 1500, 4000]) {
    if (wait) await new Promise((r) => setTimeout(r, wait));
    try { return (await keepaliveRpc("curated_share_ask", { token, p_kind: kind }))?.ok === true; } catch (e) { console.warn(`[curated] ask: ${e?.message}`); }
  }
  return false;
}

// The time they picked, kept across the sign-in page (Google takes the browser away and back).
const SLOT_KEY = "mz_curated_slot";
export function keepPickedSlot(token, propertyId, slotAt) {
  try { sessionStorage.setItem(SLOT_KEY, JSON.stringify({ token, propertyId, slotAt, at: Date.now() })); } catch { /* they pick it again */ }
}
/** The kept time for this list, once; null when there is none or it is over half an hour old. */
export function takePickedSlot(token) {
  try {
    const p = JSON.parse(sessionStorage.getItem(SLOT_KEY) || "null");
    if (p?.token !== token) return null;
    sessionStorage.removeItem(SLOT_KEY);
    return Date.now() - p.at < 30 * 60 * 1000 ? p : null;
  } catch { return null; }
}

/**
 * The same shortlist for a signed-in client who came back without the link —
 * from the app, from a bookmark, from the relax screen. Their account is the
 * key, so there is no token in play.
 */
export async function fetchMyCuratedProperties() {
  if (!isSupabaseConfigured || !supabase) return { ...EMPTY };
  try {
    const { data, error } = await supabase.rpc("my_curated_properties");
    if (error) {
      console.warn(`[curated] mine: ${error.message}`);
      return { ...EMPTY };
    }
    return shape(data);
  } catch (e) {
    console.warn(`[curated] mine threw: ${e?.message}`);
    return { ...EMPTY };
  }
}

/** How a status reads on the agent's screen. */
export const CURATED_STATUS_LABEL = {
  liked: "Liked it",
  disliked: "Did not like",
  okay: "Okay",
  visit_scheduled: "Visit scheduled",
  visited: "Visited",
  shared: "Sent, no reply yet",
  shortlisted: "Shortlisted",
  rejected: "Rejected",
};
