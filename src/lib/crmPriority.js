/**
 * CRM → Priority closures: who is on it, when they are due, and what they last
 * did (MovEazy-BE/supabase/crm_priority.sql holds who is in; the sheet's own
 * rules are in lib/prioritySheet.js).
 *
 *   pools     1, 2, 3 and 4+ BHK, read from however a flat type is written.
 *   daily     who is due a follow-up (their date, or 2 days since we last
 *             reached them), today's scorecard, who is worth adding.
 */
import { supabase, isSupabaseConfigured } from "./supabase";

async function rpc(fn, args) {
  if (!isSupabaseConfigured || !supabase) throw new Error("Not connected.");
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw error;
  return data;
}

export async function fetchPriority() {
  if (!isSupabaseConfigured || !supabase) return [];
  const { data, error } = await supabase.from("crm_priority_clients").select("client_id,active_from,added_by,added_at");
  if (error) { console.warn(`[crm] priority: ${error.message}`); return []; }
  return data ?? [];
}
/** Add clients now, or from a day (they show from that day). */
export const addToPriority = (clientIds, from = null) =>
  rpc("crm_priority_add", { p_clients: clientIds, p_from: from ? new Date(from).toISOString() : null });
/** Remove now, or until a day (they come back that day). */
export const removeFromPriority = (clientId, backOn = null) =>
  rpc("crm_priority_remove", { p_client: clientId, p_back_on: backOn ? new Date(backOn).toISOString() : null });

/* ── Pools ─────────────────────────────────────────────────────────────── */

/** "2 BHK" → "2", "4+ BHK"/"5 BHK" → "4", "1 RK"/"Villa" → null. */
export function poolOf(text) {
  const m = /(\d+)\s*\+?\s*bhk/i.exec(String(text || ""));
  if (!m) return null;
  return String(Math.min(4, Math.max(1, Number(m[1]))));
}
export function flatPool(l) {
  return poolOf(l?.flat_type) || (Number(l?.bedrooms) > 0 ? String(Math.min(4, Number(l.bedrooms))) : null);
}

/* ── Follow-ups ─────────────────────────────────────────────────────────── */

export const DAY = 24 * 60 * 60 * 1000;
/** Every priority client hears from us at least this often. */
export const CONTACT_EVERY_DAYS = 2;
const ts = (d) => (d ? new Date(d).getTime() : 0);
const endOfToday = (now) => { const d = new Date(now); d.setHours(23, 59, 59, 999); return d.getTime(); };

/**
 * Due today? Their follow-up date if one is set; otherwise 2 days since we
 * last reached them (or never). → { due, overdue, why }
 */
export function followUp(client, lastContactAt, now = Date.now()) {
  const next = ts(client?.next_follow_up_at);
  if (next) {
    if (next > endOfToday(now)) return { due: false, overdue: false, why: `Follow up ${new Date(next).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}` };
    return { due: true, overdue: next < now - DAY / 2, why: next < now ? "Follow-up date passed" : "Follow up today" };
  }
  if (!lastContactAt) return { due: true, overdue: true, why: "Never contacted" };
  const days = Math.floor((now - lastContactAt) / DAY);
  if (days >= CONTACT_EVERY_DAYS) return { due: true, overdue: days > CONTACT_EVERY_DAYS, why: `Last contact ${days}d ago` };
  return { due: false, overdue: false, why: `Contacted ${days === 0 ? "today" : `${days}d ago`}` };
}

/* ── Signals ────────────────────────────────────────────────────────────── */

/**
 * Their latest move: a like, an opened list, a visit asked for, time on the
 * site (activities with no staff email). → { at, label } | null
 */
export function lastSignal(clientId, { shortlists = [], touches = [] }) {
  let best = null;
  const take = (at, label) => { if (at && (!best || at > best.at)) best = { at, label }; };
  for (const s of shortlists) {
    if (s.client_id !== clientId) continue;
    if (s.status === "liked") take(ts(s.reacted_at), "Liked a flat");
    else if (s.status === "visit_scheduled") take(ts(s.reacted_at), "Asked for a visit");
    take(ts(s.last_opened_at || s.opened_at), "Opened a list");
  }
  for (const a of touches) {
    if (a.client_id !== clientId || String(a.actor_email || "").trim()) continue;
    take(ts(a.created_at), a.type === "visit" ? "Asked for a visit" : "Active on the site");
  }
  return best;
}

/* ── Today's scorecard ──────────────────────────────────────────────────── */

const sameDay = (t, now) => t && new Date(t).toDateString() === new Date(now).toDateString();
const CONTACT = new Set(["whatsapp", "call", "contacted", "status"]);

/** Per agent today: clients contacted, lists sent; and the team's closures. */
export function scorecard({ touches = [], shortlists = [], clients = [], priorityIds = new Set(), now = Date.now() }) {
  const by = new Map();
  const row = (who) => {
    if (!by.has(who)) by.set(who, { who, contacted: new Set(), priority: new Set(), lists: new Set() });
    return by.get(who);
  };
  for (const a of touches) {
    const who = String(a.actor_email || "").trim();
    if (!who || !CONTACT.has(a.type) || !sameDay(a.created_at, now)) continue;
    row(who).contacted.add(a.client_id);
    if (priorityIds.has(a.client_id)) row(who).priority.add(a.client_id);
  }
  for (const s of shortlists) {
    if (!s.shared_at || !sameDay(s.shared_at, now) || !s.shared_by) continue;
    row(s.shared_by).lists.add(s.client_id);
  }
  const agents = [...by.values()].map((r) => ({ who: r.who, contacted: r.contacted.size, priority: r.priority.size, lists: r.lists.size }))
    .sort((a, b2) => b2.contacted + b2.lists - (a.contacted + a.lists));
  const closures = clients.filter((c) => c.status === "closed_by_us" && sameDay(c.closed_at, now)).length;
  return { agents, closures };
}

/* ── Suggestions ────────────────────────────────────────────────────────── */

const CLOSED = new Set(["closed_by_us", "closed_outside"]);

/**
 * Worth a place in Priority: not in yet, not closed, a number, and hot by
 * temperature, a move in the last 7 days, or moving in within 30 days.
 */
export function suggestions({ clients, priorityIds, signalOf, moveInOf, now = Date.now(), limit = 30 }) {
  return clients
    .filter((c) => !priorityIds.has(c.id) && !CLOSED.has(c.status) && String(c.phone || "").replace(/\D/g, "").length >= 10)
    .map((c) => {
      const sig = signalOf(c.id);
      const moveIn = moveInOf(c);
      const why = [];
      let rank = 0;
      // On fire first, then a recent move of their own (the newer the higher), hot, then moving soon.
      if (c.temperature === "fire") { why.push("On fire"); rank += 30; }
      if (c.temperature === "hot") { why.push("Hot"); rank += 15; }
      if (sig && now - sig.at < 7 * DAY) { why.push(sig.label); rank += 20 + (1 - (now - sig.at) / (7 * DAY)) * 5; }
      if (moveIn && moveIn - now < 30 * DAY && moveIn > now - 7 * DAY) { why.push("Moving in within 30 days"); rank += 10; }
      return { c, why, rank };
    })
    .filter((x) => x.why.length)
    .sort((a, b2) => b2.rank - a.rank)
    .slice(0, limit);
}
