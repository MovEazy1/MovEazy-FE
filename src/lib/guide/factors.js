/**
 * What matters to someone renting — the factors, how much each weighs for
 * them, how an area or a flat scores on each, and how the weights learn.
 *
 *   1. The person taps a level per factor (Don't care · Nice to have ·
 *      Important · Must-have) → weightsFromLevels → % weights that add to 100.
 *   2. They can edit any %: rebalance() moves the others proportionally so the
 *      total stays 100. That's their PRESET.
 *   3. Areas rank by areaMatch(weights, areaScores) — area factors only; flat
 *      factors are kept for picking flats (flatScores, weightedFlatScore).
 *   4. Every like / dislike nudges the weights (learn): a liked flat's strong
 *      points gain weight, a disliked flat's weak points gain weight, and a
 *      dislike reason ("Size is small") adds weight to its factor directly.
 *      The database runs the same rule on every like/dislike
 *      (MovEazy-BE/supabase/rental_guide_areas.sql guide_learn) — keep them in step.
 *
 * Scores are 0–1 (1 = best for the renter); null = we don't know.
 */

export const LEVELS = [
  { id: 0, label: "Don't care", short: "No", pts: 0 },
  { id: 1, label: "Nice to have", short: "Nice", pts: 1 },
  { id: 2, label: "Important", short: "Important", pts: 3 },
  { id: 3, label: "Must-have", short: "Must", pts: 6 },
];
export const MUST = 3;

/** kind "area": changes which areas we suggest. kind "flat": kept for picking flats. `def`: the starting level. */
export const FACTORS = [
  { key: "commute", label: "Short commute", kind: "area", def: 2 },
  { key: "budget", label: "Lower rent", kind: "area", def: 2 },
  { key: "society", label: "Gated society & amenities", kind: "area", def: 1 },
  { key: "safety", label: "Neighbourhood quality & safety", kind: "area", def: 2 },
  { key: "cafes", label: "Cafes & eating out", kind: "area", def: 1 },
  { key: "walk", label: "Walkability", kind: "area", def: 1 },
  { key: "traffic", label: "Low traffic near home", kind: "area", def: 1 },
  { key: "quiet", label: "Quiet streets", kind: "area", def: 1 },
  { key: "green", label: "Parks & greenery", kind: "area", def: 1 },
  { key: "metro", label: "Metro nearby", kind: "area", def: 0 },
  { key: "schools", label: "Schools nearby", kind: "area", def: 0 },
  { key: "light", label: "Sunlight & ventilation", kind: "flat", def: 2 },
  { key: "space", label: "Spaciousness", kind: "flat", def: 1 },
  { key: "looks", label: "Looks & interiors", kind: "flat", def: 1 },
  { key: "furnished", label: "Furnishing", kind: "flat", def: 1 },
  { key: "utilities", label: "Power backup & water", kind: "flat", def: 2 },
  { key: "parking", label: "Parking", kind: "flat", def: 1 },
  { key: "balcony", label: "Balcony / view", kind: "flat", def: 1 },
  { key: "pets", label: "Pet-friendly", kind: "flat", def: 0 },
];
export const FACTOR_KEYS = FACTORS.map((f) => f.key);
export const AREA_KEYS = FACTORS.filter((f) => f.kind === "area").map((f) => f.key);
export const factorLabel = (k) => FACTORS.find((f) => f.key === k)?.label || k;

/** Starting levels (a family also starts with schools as Important). */
export function defaultLevels(group = "") {
  const out = Object.fromEntries(FACTORS.map((f) => [f.key, f.def]));
  if (group === "family") out.schools = 2;
  return out;
}

/* ── Top 3 ──────────────────────────────────────────────────────────────── */

/** The "pick your top 3" tiles: 8 about the area, 4 about the flat (everything else lives in Advanced). */
export const PICK_KEYS = ["commute", "budget", "society", "safety", "cafes", "walk", "traffic", "metro", "space", "light", "looks", "utilities"];
export const PICK_LABELS = {
  commute: "Short commute", budget: "Lower rent", society: "Gated society", safety: "Safe area", cafes: "Cafes", walk: "Walkable",
  traffic: "Calm roads", metro: "Metro nearby", space: "Spacious", light: "Sunlight & air", looks: "Good interiors", utilities: "Power & water",
};
export const PICK_COUNT = 3;
/** 1st pick counts most. */
const PICK_PTS = [12, 9, 7];
/** Commute and rent are asked anyway (offices, budget): they always count a little. */
const BASE_PTS = 3;

/**
 * Top-3 picks (in order) → { levels, weights }. The picks are "Important";
 * commute and rent keep a small base weight when not picked (a family's
 * schools too); everything else keeps a trace of its usual level.
 */
export function fromPicks(picks, group = "") {
  const levels = {};
  const pts = {};
  const based = (k) => k === "commute" || k === "budget" || (k === "schools" && group === "family");
  for (const f of FACTORS) {
    const i = (picks || []).indexOf(f.key);
    if (i >= 0 && i < PICK_COUNT) {
      levels[f.key] = 2;
      pts[f.key] = PICK_PTS[i];
    } else if (based(f.key)) {
      levels[f.key] = 1;
      pts[f.key] = BASE_PTS;
    } else {
      levels[f.key] = Math.min(f.def, 1);
      pts[f.key] = levels[f.key] ? 0.5 : 0;
    }
  }
  return { levels, weights: roundTo(pts) };
}

/** A saved plan's top 3, if it has a full, valid one (kept even when they moved on to Advanced). */
export function savedPicks(plan) {
  const p = plan?.picks;
  if (!Array.isArray(p) || p.length !== PICK_COUNT) return null;
  return p.every((k) => FACTOR_KEYS.includes(k)) && new Set(p).size === PICK_COUNT ? p : null;
}

/** Whole numbers that add to `total` (largest remainder). */
export function roundTo(values, total = 100) {
  const keys = Object.keys(values);
  const sum = keys.reduce((s, k) => s + Math.max(0, values[k]), 0);
  if (!sum) return Object.fromEntries(keys.map((k) => [k, 0]));
  const raw = keys.map((k) => [k, (Math.max(0, values[k]) / sum) * total]);
  const out = Object.fromEntries(raw.map(([k, v]) => [k, Math.floor(v)]));
  let left = total - Object.values(out).reduce((s, v) => s + v, 0);
  for (const [k] of [...raw].sort((a, b) => (b[1] % 1) - (a[1] % 1))) {
    if (left <= 0) break;
    out[k] += 1;
    left -= 1;
  }
  return out;
}

/** Levels → % weights adding to 100. Everything "Don't care" → an even split of the area factors. */
export function weightsFromLevels(levels) {
  const pts = Object.fromEntries(FACTOR_KEYS.map((k) => [k, LEVELS[levels?.[k] ?? 0]?.pts ?? 0]));
  if (!Object.values(pts).some((v) => v > 0)) for (const k of AREA_KEYS) pts[k] = 1;
  return roundTo(pts);
}

/**
 * Set one factor's % and move the others proportionally so the total stays
 * 100. If the others were all 0, the rest is shared among them evenly.
 */
export function rebalance(weights, key, value) {
  const v = Math.max(0, Math.min(100, Math.round(Number(value) || 0)));
  const others = FACTOR_KEYS.filter((k) => k !== key);
  const otherSum = others.reduce((s, k) => s + (weights[k] || 0), 0);
  const rest = 100 - v;
  const scaled = Object.fromEntries(others.map((k) => [k, otherSum > 0 ? ((weights[k] || 0) / otherSum) * rest : rest / others.length]));
  return { ...roundTo(scaled, rest), [key]: v };
}

const clamp01 = (x) => Math.max(0, Math.min(1, x));
/** A 1–5 team score → 0–1. */
export const fromFive = (x) => (Number.isFinite(Number(x)) && x !== null && x !== "" ? clamp01((Number(x) - 1) / 4) : null);

/** Commute: the worst-off person's share of their limit (strain) → 0–1. Half the limit or less is 1; 1.6× is 0. */
export const commuteScore = (strain) => (Number.isFinite(strain) ? clamp01((1.6 - strain) / 1.1) : 0);

/** Rent against a budget → 0–1: at or under budget is 1, 30% over is 0. Unknown → null. */
export function budgetScore(rent, budget) {
  const r = Number(rent);
  const b = Number(budget);
  if (!(r > 0) || !(b > 0)) return null;
  return r <= b ? 1 : clamp01(1 - (r - b) / (0.3 * b));
}

/** Metro: open station within 0.8 km is 1, 4 km or more is 0. */
export const metroScore = (km) => (Number.isFinite(km) ? clamp01((4 - km) / 3.2) : null);

/** Gated societies: how many in the area's reach → 0–1 (15+ is plenty). */
export const societyScore = (count) => (Number.isFinite(count) ? clamp01(count / 15) : null);

/**
 * An area's scores for a person: its profile (team-set 1–5 scores and the
 * society count), their commute strain there, its typical rent for their flat
 * type against their budget, and the nearest open metro.
 */
export function areaScores(area, { strain = null, rent = null, budget = null, metroKm = null } = {}) {
  const s = area?.scores || {};
  return {
    commute: strain === null ? null : commuteScore(strain),
    budget: budgetScore(rent, budget),
    // The team's 1–5 call first (the live count includes small apartment blocks), the count when there's none.
    society: fromFive(s.society) ?? societyScore(area?.societies),
    safety: fromFive(s.safety),
    cafes: fromFive(s.cafes),
    walk: fromFive(s.walk),
    traffic: fromFive(s.traffic),
    quiet: fromFive(s.quiet),
    green: fromFive(s.green),
    metro: metroScore(metroKm),
    schools: fromFive(s.schools),
  };
}

/** Below this an area "doesn't meet" a must-have. */
export const MISS_BELOW = 0.4;
/** …except commute (anyone over their limit) and rent (over budget), which are missed as soon as they're over. */
const MISS_AT = { commute: commuteScore(1) - 1e-9, budget: 1 - 1e-9 };

/**
 * How well an area fits someone's weights (area factors only) → { score 0–100,
 * misses: must-have factors it fails }. An unknown score counts as middling.
 */
export function areaMatch(weights, scores, levels = {}) {
  let num = 0;
  let den = 0;
  const misses = [];
  for (const k of AREA_KEYS) {
    const w = weights?.[k] || 0;
    if (!w) continue;
    const v = scores[k] === null || scores[k] === undefined ? 0.5 : scores[k];
    num += w * v;
    den += w;
    if (levels[k] === MUST && scores[k] !== null && scores[k] !== undefined && scores[k] < (MISS_AT[k] ?? MISS_BELOW)) misses.push(k);
  }
  const base = den ? (num / den) * 100 : 50;
  // A missed must-have pulls the area well down (it still shows, marked).
  return { score: Math.round(base * Math.pow(0.7, misses.length)), misses };
}

/* ── Flats ───────────────────────────────────────────────────────────────── */

const TYPICAL_SQFT = { "1 RK": 350, "1 BHK": 600, "2 BHK": 1050, "3 BHK": 1500, "4 BHK": 2100 };
const has = (arr, re) => (arr || []).some((x) => re.test(String(x)));

/**
 * A flat's scores: its own facts (amenities, furnishing, size) for the flat
 * factors and its area's profile for the area ones. ctx: { area, budget,
 * commuteStrain, metroKm }.
 */
export function flatScores(listing, ctx = {}) {
  const l = listing || {};
  const am = l.amenities || [];
  const rules = l.house_rules || l.houseRules || [];
  const area = ctx.area ? areaScores(ctx.area, { strain: ctx.commuteStrain ?? null, rent: l.rent, budget: ctx.budget, metroKm: ctx.metroKm ?? null }) : {};
  const furn = String(l.furnishing || "").toLowerCase();
  const furnished = /full/.test(furn) ? 1 : /semi/.test(furn) ? 0.6 : furn ? 0.2 : null;
  const sqft = Number(l.area_sqft || l.areaSqft);
  const typical = TYPICAL_SQFT[l.flat_type || l.flatType];
  const amenityCount = ["Gym", "Swimming Pool", "Security", "Lift", "Power Backup", "Garden", "Covered Parking"].filter((a) => am.includes(a)).length;
  return {
    ...area,
    commute: ctx.commuteStrain === undefined || ctx.commuteStrain === null ? area.commute ?? null : commuteScore(ctx.commuteStrain),
    budget: budgetScore(l.rent, ctx.budget),
    society: am.includes("Gated Society") ? 1 : Math.max(area.society ?? 0, clamp01(amenityCount / 5)) || (area.society ?? null),
    quiet: am.includes("Quiet Area") ? 1 : area.quiet ?? null,
    metro: am.includes("Near Metro") ? 1 : area.metro ?? null,
    light: am.includes("Good Sunlight") ? 0.9 : null,
    space: sqft > 0 && typical ? clamp01((sqft / typical - 0.7) / 0.6) : null,
    looks: furnished === null && !am.includes("Modular Kitchen") ? null : clamp01((furnished ?? 0.3) * 0.8 + (am.includes("Modular Kitchen") ? 0.25 : 0)),
    furnished,
    utilities: am.includes("Power Backup") ? 1 : 0.4,
    parking: am.includes("Covered Parking") ? 1 : am.includes("Outside Car Parking") ? 0.6 : 0.2,
    balcony: am.includes("Balcony") ? 1 : 0.3,
    pets: am.includes("Pet Friendly") ? 1 : has(rules, /no pets?/i) ? 0 : null,
  };
}

/** A flat's fit for someone's weights (all factors) → 0–100. */
export function weightedFlatScore(weights, scores) {
  let num = 0;
  let den = 0;
  for (const k of FACTOR_KEYS) {
    const w = weights?.[k] || 0;
    if (!w) continue;
    const v = scores[k] === null || scores[k] === undefined ? 0.5 : scores[k];
    num += w * v;
    den += w;
  }
  return den ? Math.round((num / den) * 100) : 50;
}

/* ── Learning ────────────────────────────────────────────────────────────── */

/** Dislike reasons (visit feedback, typed or built in) → the factor they speak to. */
export function reasonFactors(reasons) {
  const out = new Set();
  for (const r of reasons || []) {
    const t = String(r).toLowerCase();
    if (/size_small|flat_small|small|cramped|space/.test(t)) out.add("space");
    if (/ventilation|sunlight|dark|light|air/.test(t)) out.add("light");
    if (/office_distance|distance|far|commute/.test(t)) out.add("commute");
    if (/amenit|gym|pool|club/.test(t)) out.add("society");
    if (/nois|loud/.test(t)) out.add("quiet");
    if (/traffic|jam/.test(t)) out.add("traffic");
    if (/parking/.test(t)) out.add("parking");
    if (/water|power|backup|tanker/.test(t)) out.add("utilities");
    if (/rent|expensive|costly|price|budget/.test(t)) out.add("budget");
    if (/old|dirty|interior|paint|look|condition/.test(t)) out.add("looks");
    if (/furnish/.test(t)) out.add("furnished");
    if (/balcony|view/.test(t)) out.add("balcony");
    if (/pet/.test(t)) out.add("pets");
    if (/metro/.test(t)) out.add("metro");
    if (/^location$|locality|neighbou?rhood|unsafe|safety/.test(t)) out.add("safety");
  }
  return [...out];
}

export const LEARN_RATE = 6; // points per unit of score difference
export const REASON_BOOST = 4; // points per reason
export const LEARN_CAP = 8; // most points one reaction can move in total
export const MUST_FLOOR = 5; // a must-have never drops below this

/**
 * One reaction's nudge → { weights, delta } (delta: points per factor before
 * the 100-total is restored). like: the flat's strong points gain; dislike:
 * its weak points gain; reasons add REASON_BOOST each.
 */
export function learn(weights, scores, reaction, reasons = [], levels = {}) {
  const known = FACTOR_KEYS.filter((k) => scores?.[k] !== null && scores?.[k] !== undefined);
  const mean = known.length ? known.reduce((s, k) => s + scores[k], 0) / known.length : 0;
  const d = Object.fromEntries(FACTOR_KEYS.map((k) => [k, 0]));
  if (reaction === "like" || reaction === "dislike") {
    for (const k of known) d[k] = LEARN_RATE * (reaction === "like" ? scores[k] - mean : mean - scores[k]);
  }
  for (const k of reasonFactors(reasons)) d[k] += REASON_BOOST;
  const moved = FACTOR_KEYS.reduce((s, k) => s + Math.abs(d[k]), 0);
  if (moved > LEARN_CAP) for (const k of FACTOR_KEYS) d[k] *= LEARN_CAP / moved;
  const raw = Object.fromEntries(FACTOR_KEYS.map((k) => [k, Math.max(levels[k] === MUST ? MUST_FLOOR : 0, (weights?.[k] || 0) + d[k])]));
  return { weights: roundTo(raw), delta: Object.fromEntries(FACTOR_KEYS.filter((k) => Math.abs(d[k]) >= 0.5).map((k) => [k, Math.round(d[k] * 10) / 10])) };
}

/** The factors whose weight moved most between two weight sets, biggest first → [{ key, from, to }]. */
export function biggestMoves(before, after, n = 2) {
  return FACTOR_KEYS.map((k) => ({ key: k, from: before?.[k] || 0, to: after?.[k] || 0 }))
    .filter((m) => m.from !== m.to)
    .sort((a, b) => Math.abs(b.to - b.from) - Math.abs(a.to - a.from))
    .slice(0, n);
}
