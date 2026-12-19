/**
 * The brokers between us and a flat's owner, and who earns what.
 *
 * A chain is a list in order: Broker 1 is who we talk to, each next one is the
 * previous one's contact, and the last one is in touch with the owner. Each item
 * is { broker_id, name, phone, agency, pct }. MovEazy earns whatever the
 * percentages leave, so a split always adds up to 100.
 *
 * The defaults are also in the database (crm_default_share, crm_broker_chain.sql).
 */
import { formatForDisplay, normalizeIndianMobile } from "./mobile";

export const MAX_BROKERS = 4;

const DEFAULTS = { 0: [], 1: [50], 2: [30, 40], 3: [25, 25, 25], 4: [20, 20, 20, 20] };
export const defaultShares = (count) => DEFAULTS[count] ?? [];

/** The chain with the usual percentages for its length. */
export const withDefaultShares = (chain) => chain.map((b, i) => ({ ...b, pct: defaultShares(chain.length)[i] ?? 0 }));

export const isDefaultSplit = (chain) => chain.every((b, i) => Number(b.pct) === defaultShares(chain.length)[i]);

const pctOf = (b) => (b.pct === "" || b.pct == null ? NaN : Number(b.pct));

/** MovEazy's own percentage: what the brokers leave. */
export const moveazyPct = (chain) =>
  Math.round((100 - chain.reduce((t, b) => t + (pctOf(b) || 0), 0)) * 100) / 100;

/** Whole rupees for everyone; MovEazy takes the rounding, as the database does. */
export function splitAmounts(total, chain) {
  if (total === "" || total == null || !Number.isFinite(Number(total))) return { brokers: chain.map(() => null), moveazy: null };
  const brokers = chain.map((b) => Math.round((Number(total) * (pctOf(b) || 0)) / 100));
  return { brokers, moveazy: Number(total) - brokers.reduce((t, n) => t + n, 0) };
}

/** What still has to be fixed before this chain can be saved, in words. */
export function chainProblems(chain) {
  const out = [];
  chain.forEach((b, i) => {
    if (!b.broker_id) out.push(`Broker ${i + 1}`);
    else if (!normalizeIndianMobile(b.phone)) out.push(`Broker ${i + 1}'s mobile`);
    const p = pctOf(b);
    if (!(p >= 0 && p <= 100)) out.push(`Broker ${i + 1}'s %`);
  });
  if (moveazyPct(chain) < 0) out.push("Brokerage split over 100%");
  return out;
}

/** "Ravi +2" */
export const chainLabel = (chain) =>
  chain?.length ? `${chain[0].name || "Broker"}${chain.length > 1 ? ` +${chain.length - 1}` : ""}` : "";

/** Who this broker deals with on either side, for the chain view. */
export function chainRole(i, count) {
  const last = i === count - 1;
  if (count === 1) return "In touch with us and the owner";
  if (i === 0) return "In touch with us";
  return last ? `Broker ${i}'s contact · in touch with the owner` : `Broker ${i}'s contact`;
}

/** Every way somebody might type one of these brokers into a search box. */
export const chainSearchText = (chain) =>
  (chain ?? []).map((b) => {
    const p = normalizeIndianMobile(b.phone);
    return [b.name, b.agency, b.phone, p && `+91${p} +91 ${formatForDisplay(p)} 0${p}`].filter(Boolean).join(" ");
  }).join(" ").toLowerCase();

/** What the database functions take. */
export const chainPayload = (chain) => chain.map((b) => ({ broker_id: b.broker_id, pct: Number(b.pct) }));
