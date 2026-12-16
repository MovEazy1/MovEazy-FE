/**
 * Brokers among the CRM's leads (MovEazy-BE/supabase/crm_mark_broker.sql).
 *
 * A lead shows as Broker when its number is a MovEazy Partner's (any status,
 * second number too), is in the CRM Brokers directory, or the team marked it.
 * Marking makes them a partner with no Premium: at once if the lead has an
 * account, otherwise the moment that number signs in to the Partners app.
 */
import { supabase, isSupabaseConfigured } from "./supabase";
import { normalizeIndianMobile } from "./mobile";
import { PARTNER_ORIGIN } from "./partnerPlans";

/** Every broker number the CRM knows. Never fails the CRM: [] when it can't be read. */
export async function fetchBrokerPhones() {
  if (!isSupabaseConfigured || !supabase) return [];
  try {
    const { data, error } = await supabase.rpc("crm_broker_phones");
    if (error) return [];
    return data ?? [];
  } catch {
    return [];
  }
}

/** rows → Map(10-digit mobile → row). */
export function brokerIndex(rows) {
  const m = new Map();
  for (const r of rows ?? []) {
    const ph = normalizeIndianMobile(r?.phone);
    if (ph) m.set(ph, r);
  }
  return m;
}

/** The broker row for this number, or null. */
export function brokerOf(index, phone) {
  const ph = normalizeIndianMobile(phone);
  return (ph && index?.get(ph)) || null;
}

/**
 * Where a number stands:
 *   partner   — a MovEazy Partner (status says which)
 *   waiting   — marked, not signed in to the Partners app yet
 *   directory — only in the CRM Brokers directory
 *   none      — not a broker
 */
export function brokerState(row) {
  if (!row) return "none";
  if (row.partner_status) return "partner";
  if (row.marked) return "waiting";
  if (row.in_directory) return "directory";
  return "none";
}

const STATUS_WORD = { approved: "approved", pending: "pending approval", suspended: "suspended" };

/** One line for the lead record. */
export function brokerLine(row) {
  switch (brokerState(row)) {
    case "partner":
      return `MovEazy Partner · ${STATUS_WORD[row.partner_status] || row.partner_status}`;
    case "waiting":
      return `Marked broker · joins as a partner (${row.marked_city || "Bengaluru"}) when they sign in to the Partners app`;
    case "directory":
      return "In the CRM Brokers directory · not a MovEazy Partner";
    default:
      return "";
  }
}

/** The team marks a lead Broker. → { state: 'partner' | 'waiting', already, city, directory } */
export async function markBroker(clientId, city) {
  const { data, error } = await supabase.rpc("crm_mark_broker", { p_client: clientId, p_city: city });
  if (error) throw error;
  return data;
}

/** The team undoes a mark. → { partner_removed, stays_partner, directory_removed } */
export async function unmarkBroker(clientId) {
  const { data, error } = await supabase.rpc("crm_unmark_broker", { p_client: clientId });
  if (error) throw error;
  return data;
}

/** What a toast says after undo. */
export function unmarkMessage(r) {
  if (r?.partner_removed) return "Broker mark undone · removed from MovEazy Partners";
  if (r?.stays_partner) return "Broker mark undone · they stay a partner (they've used the Partners app)";
  return "Broker mark undone";
}

/** The WhatsApp invite the team can send after marking. */
export function partnerInviteMessage(name) {
  const first = String(name || "").trim().split(/\s+/)[0];
  return `Hi${first ? ` ${first}` : ""}, we've added you as a MovEazy Partner. `
    + `Sign in with Google here and add this number to get started: ${PARTNER_ORIGIN}`;
}
