/**
 * Reading and saving broker chains and deal splits (MovEazy-BE crm_broker_chain.sql).
 *
 * Staff only: neither table answers a tenant, a partner or a calling executive.
 * Imported only by CRM pages.
 */
import { supabase, isSupabaseConfigured } from "./supabase";
import { chainPayload } from "./brokerSplit";

const BROKER = "broker:crm_brokers(name,phone,agency)";
const item = (r) => ({
  broker_id: r.broker_id, pct: Number(r.share_pct), position: r.position,
  name: r.broker?.name ?? "", phone: r.broker?.phone ?? "", agency: r.broker?.agency ?? "",
});

/** Every row of a query, a page at a time (the API returns at most 1,000 at once). */
async function all(query) {
  const out = [];
  for (;;) {
    const { data, error } = await query().range(out.length, out.length + 999);
    if (error) throw error;
    if (!data?.length) return out;
    out.push(...data);
    if (data.length < 1000) return out;
  }
}

/** One flat's brokers, in order. Throws when they can't be read, so a save never wipes what wasn't seen. */
export async function fetchFlatChain(propertyId) {
  if (!propertyId || !isSupabaseConfigured || !supabase) return [];
  const { data, error } = await supabase.from("inventory_brokers")
    .select(`broker_id,position,share_pct,${BROKER}`).eq("property_id", propertyId).order("position");
  if (error) throw error;
  return (data ?? []).map(item);
}

/** The flat behind an MZ- id or its code (BLR-HSR-00142), or "" when there is none. */
export async function findFlatId(typed) {
  const id = String(typed || "").trim().toUpperCase();
  if (!/^[A-Z0-9-]{4,30}$/.test(id) || !isSupabaseConfigured || !supabase) return "";
  const { data, error } = await supabase.from("inventory").select("property_id").or(`property_id.eq.${id},code.eq.${id}`).limit(1);
  if (error) throw error;
  return data?.[0]?.property_id ?? "";
}

/** property_id → its chain, for every flat that has one. */
export async function fetchChainMap() {
  if (!isSupabaseConfigured || !supabase) return {};
  const out = {};
  const rows = await all(() => supabase.from("inventory_brokers")
    .select(`property_id,broker_id,position,share_pct,${BROKER}`).order("property_id").order("position"));
  for (const r of rows) (out[r.property_id] ??= []).push(item(r));
  return out;
}

/** Every flat's brokers as plain links, for the Brokers page. */
export async function fetchBrokerLinks() {
  if (!isSupabaseConfigured || !supabase) return [];
  return all(() => supabase.from("inventory_brokers").select("property_id,broker_id,position").order("property_id").order("position"))
    .catch(() => []);
}

export async function saveFlatChain(propertyId, chain) {
  const { error } = await supabase.rpc("crm_flat_brokers_save", { p_property: propertyId, p_chain: chainPayload(chain) });
  if (error) throw error;
}

/** Every broker's part of every closed deal this person can see. */
export async function fetchDealShares() {
  if (!isSupabaseConfigured || !supabase) return [];
  const rows = await all(() => supabase.from("crm_deal_shares")
    .select(`id,client_id,broker_id,position,share_pct,amount,paid_at,paid_by,${BROKER}`).order("client_id").order("position"));
  return rows.map((r) => ({ ...item(r), id: r.id, client_id: r.client_id, amount: r.amount == null ? null : Number(r.amount), paid_at: r.paid_at, paid_by: r.paid_by }));
}

/** Save a deal's total and split (null chain: the flat's own). Resolves to { brokerage_total, brokerage_amount }. */
export async function saveDealSplit(clientId, total, chain) {
  const { data, error } = await supabase.rpc("crm_deal_split_save", {
    p_client: clientId, p_total: total, p_shares: chain ? chainPayload(chain) : null,
  });
  if (error) throw error;
  return data;
}

/** Mark a broker's share paid, or undo it. Resolves to { paid_at, paid_by }. */
export async function markSharePaid(shareId, paid) {
  const { data, error } = await supabase.rpc("crm_deal_share_paid", { p_share: shareId, p_paid: paid });
  if (error) throw error;
  return data;
}
