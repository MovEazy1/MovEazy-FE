/**
 * Moved in (MovEazy-BE/supabase/moved_in.sql).
 *
 * Once the CRM marks a client closed (by us or outside), they get a page —
 * signed in on their tenant home, or signed out through a WhatsApp link
 * (/moved-in/<token>) — with a feedback form, a rent agreement, their flat,
 * refer a friend (₹1,000 to them when the friend takes a flat through us,
 * ₹1,000 off the friend's brokerage) and list your old flat.
 */
import { supabase, isSupabaseConfigured } from "./supabase";
import { FURNISHING, emptyRequest } from "./rentAgreements";

async function rpc(fn, args) {
  if (!isSupabaseConfigured || !supabase) throw new Error("Not connected.");
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw error;
  return data;
}

/* ── Vocabulary ──────────────────────────────────────────────────────────── */

export const RATINGS = [
  { id: "speed", label: "How would you rate us on speed?" },
  { id: "coordination", label: "How would you rate us on coordination?" },
  { id: "understanding", label: "How would you rate us on understanding your requirement?" },
];

export const RECOMMEND = [
  { id: "moveazy", label: "MovEazy" },
  { id: "ground_brokers", label: "Ground brokers" },
  { id: "housing", label: "Housing" },
  { id: "nobroker", label: "NoBroker" },
  { id: "none", label: "No platform as such" },
];
export const recommendLabel = (id) => RECOMMEND.find((r) => r.id === id)?.label ?? id ?? "—";

/** Closed outside only: why not MovEazy. */
export const LOST_REASONS = [
  { id: "nobroker", label: "Found it on NoBroker" },
  { id: "housing", label: "Found it on Housing" },
  { id: "price", label: "Price / rent too high" },
  { id: "not_found", label: "Didn't find my area / type" },
  { id: "too_slow", label: "Too slow / timing" },
  { id: "direct", label: "Found via a friend / owner directly" },
  { id: "other", label: "Other" },
];
export const lostLabel = (id) => LOST_REASONS.find((r) => r.id === id)?.label ?? id ?? "";

export const REFERRAL_AMOUNT = 1000;

/* ── The customer's side ─────────────────────────────────────────────────── */

/** The page: token from the link, or null for the signed-in tenant's own. */
export const fetchMovedIn = (token = null) => rpc("moved_in_page", { p_token: token || null });

export function validateFeedback(f, { outside = false, hasPartner = false } = {}) {
  const errs = [];
  for (const r of RATINGS) if (!(f[r.id] >= 1 && f[r.id] <= 5)) errs.push(r.id);
  if (hasPartner && !(f.partner_rating >= 1 && f.partner_rating <= 5)) errs.push("partner_rating");
  if (!RECOMMEND.some((r) => r.id === f.recommend)) errs.push("recommend");
  if (outside && !LOST_REASONS.some((r) => r.id === f.lost_reason)) errs.push("lost_reason");
  if (outside && f.lost_reason === "other" && !String(f.lost_other || "").trim()) errs.push("lost_other");
  return errs;
}

export const submitFeedback = (token, answers) => rpc("moved_in_feedback", { p_token: token || null, p: answers });
export const saveReferralUpi = (token, upi) => rpc("moved_in_set_upi", { p_token: token || null, p_upi: upi });

/** The friend-facing share link for a referral code. */
export const referralUrl = (code, origin = typeof window !== "undefined" ? window.location.origin : "https://moveazy.co.in") =>
  `${origin}/r/${encodeURIComponent(code)}`;

export const referralShareText = (firstName, code, origin) =>
  `I found my flat through MovEazy. Use my link and get ₹${REFERRAL_AMOUNT.toLocaleString("en-IN")} off the brokerage when you take a flat through them: ${referralUrl(code, origin)}`;

/** The rent-agreement form, prefilled from what we know of the flat. */
export function rentFormFromPrefill(p = {}, role = "tenant") {
  const base = emptyRequest(role, p.city || "");
  const furn = FURNISHING.find((x) => x.toLowerCase().replace(/[^a-z]/g, "") === String(p.furnishing || "").toLowerCase().replace(/[^a-z]/g, ""));
  return {
    ...base,
    area: p.area || "",
    address: { ...base.address, street: p.address || "" },
    flat_type: p.flat_type || "",
    furnishing: furn || base.furnishing,
    rent: p.rent != null ? String(p.rent) : "",
    deposit: p.deposit != null ? String(p.deposit) : "",
    owner: { ...base.owner, name: p.owner_name || "", mobile: p.owner_phone || "" },
    tenant: { ...base.tenant, name: p.tenant_name || "", mobile: p.tenant_phone || "", email: p.tenant_email || "" },
  };
}

const RENT_PREFILL_KEY = "moveazy_rent_prefill";
export function stashRentPrefill(p) {
  try { sessionStorage.setItem(RENT_PREFILL_KEY, JSON.stringify(p || {})); } catch { /* private mode: the form just starts empty */ }
}
/** The /rent page opens the request form with it. Kept through a Google
 *  sign-in round trip; cleared once the request is sent or cancelled. */
export function takeRentPrefill() {
  try {
    const raw = sessionStorage.getItem(RENT_PREFILL_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}
export function clearRentPrefill() {
  try { sessionStorage.removeItem(RENT_PREFILL_KEY); } catch { /* ignore */ }
}

/* ── The friend's side ───────────────────────────────────────────────────── */

const REF_KEY = "moveazy_ref";
export const referralOpen = (code) => rpc("referral_open", { p_code: code });
export function storeReferral(code) {
  const c = String(code || "").trim().toUpperCase();
  if (!/^[0-9A-F]{6}$/.test(c)) return;
  try { if (!localStorage.getItem(REF_KEY)) localStorage.setItem(REF_KEY, c); } catch { /* ignore */ }
}
export function storedReferral() {
  try { return localStorage.getItem(REF_KEY) || ""; } catch { return ""; }
}
/** After sign-in: claim the code they arrived with, once. Never throws. */
export async function claimStoredReferral() {
  const code = storedReferral();
  if (!code) return null;
  try {
    const r = await rpc("referral_claim", { p_code: code });
    // no_client: the CRM row is created a moment after sign-up, so try again next load.
    if (r?.reason !== "no_client") { try { localStorage.removeItem(REF_KEY); } catch { /* ignore */ } }
    return r;
  } catch { return null; }
}

/* ── CRM ─────────────────────────────────────────────────────────────────── */

export const fetchFeedbackLink = (clientId) => rpc("crm_feedback_link", { p_client: clientId });
export const reopenFeedback = (clientId) => rpc("crm_feedback_reopen", { p_client: clientId });
export const fetchFeedbackList = (city = null) => rpc("crm_feedback_list", { p_city: city || null });
export const fetchReferralPayouts = () => rpc("crm_referral_payouts", {});
export const markReferralPaid = (id, paid = true) => rpc("crm_referral_mark_paid", { p_id: id, p_paid: paid });
export const setReferredBy = (clientId, referrerId) => rpc("crm_set_referred_by", { p_client: clientId, p_referrer: referrerId || null });

export const movedInUrl = (token, origin = "https://moveazy.co.in") => `${origin}/moved-in/${token}`;

/** The prefilled WhatsApp the CRM opens after closing. */
export function feedbackWhatsApp({ token, first_name: firstName, phone }, { outside = false, origin } = {}) {
  const hi = firstName && firstName !== "A friend" ? `Hi ${firstName}` : "Hi";
  const body = outside
    ? `${hi}, glad you found a home! Could you take 1 minute to tell us how MovEazy did? It helps us get better: ${movedInUrl(token, origin)}`
    : `${hi}, congratulations on your new home! 🎉 Please take 1 minute to rate us. The same page has your flat details, your rent agreement and ₹${REFERRAL_AMOUNT.toLocaleString("en-IN")} for every friend you refer: ${movedInUrl(token, origin)}`;
  const digits = String(phone || "").replace(/\D/g, "");
  const to = digits.length === 10 ? `91${digits}` : digits;
  return `https://wa.me/${to}?text=${encodeURIComponent(body)}`;
}
