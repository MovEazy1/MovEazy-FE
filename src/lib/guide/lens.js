/**
 * The map's area view — what the visitor wants to check (gated societies,
 * walkability, cafes, local traffic, rent, or their own fit): each area's
 * 0–1 value (1 = best for a renter), its colour, and the legend in words
 * ("Green = many gated societies … Most: Haralur, Kasavanahalli …").
 * Shared by the map (GuideMap, loaded later) and the page around it.
 */
import { fromFive, societyScore } from "./factors";
import { areaRent } from "./rank";

export const LENS_COLORS = [["#16A34A", 0.75], ["#84CC16", 0.55], ["#EAB308", 0.4], ["#F97316", 0.25], ["#DC2626", -1]];
export const lensColor = (v) => (v === null || v === undefined ? "#94A3B8" : LENS_COLORS.find(([, at]) => v >= at)[0]);

/** Each area's value under the view, 0–1 (1 = best for a renter), or null when we don't know. */
export function lensValues(lens, areas, rents, bhk, levels) {
  const out = {};
  if (!lens) return out;
  if (lens === "rent") {
    const vals = areas.map((a) => [a.key, a.rent?.value ?? areaRent(rents, a.label, bhk, (levels?.society ?? 0) >= 2)?.value ?? null]);
    const known = vals.map(([, v]) => v).filter((v) => v > 0);
    const lo = Math.min(...known);
    const hi = Math.max(...known);
    for (const [k, v] of vals) out[k] = v > 0 ? (hi > lo ? 1 - (v - lo) / (hi - lo) : 0.6) : null;
    return out;
  }
  for (const a of areas) {
    const raw = a.profileScores || a.scores || {};
    out[a.key] = lens === "match" ? (a.match ? a.match.score / 100 : null)
      : lens === "society" ? (fromFive(raw.society) ?? societyScore(a.societies))
      : fromFive(raw[lens]);
  }
  return out;
}

/** What green and red mean, and the best and worst areas by name. */
const WORDS = {
  match: { good: "fits what matters to you", bad: "fits you least", best: "Best for you", worst: null },
  society: { good: "many gated societies", bad: "few", best: "Most", worst: "Fewest" },
  walk: { good: "easy to walk to shops and cafes", bad: "you'll need a vehicle", best: "Most walkable", worst: "Least" },
  cafes: { good: "lots of cafes and places to eat", bad: "very few", best: "Most", worst: "Fewest" },
  traffic: { good: "calm local roads", bad: "jammed local roads", best: "Calmest", worst: "Worst" },
  rent: { good: "cheaper", bad: "costlier", best: "Cheapest", worst: "Costliest" },
};

export function lensWords(lens, areas, rents, bhk, levels) {
  const w = WORDS[lens];
  if (!w) return null;
  const values = lensValues(lens, areas, rents, bhk, levels);
  // Ties (many areas share a 5/5) go to the one with more to show for it.
  const extra = (a) => (lens === "society" ? Number(a.societies) || 0 : lens === "cafes" ? Number(a.osm?.eat) || 0 : 0);
  const known = areas.filter((a) => values[a.key] !== null && values[a.key] !== undefined)
    .sort((a, b) => values[b.key] - values[a.key] || extra(b) - extra(a));
  const good = lens === "rent" ? `cheaper for a ${bhk}` : w.good;
  return {
    key: `Green = ${good} · Red = ${w.bad}${lens === "rent" ? " · Grey = no rent set yet" : ""}`,
    best: known.length ? `${w.best}: ${known.slice(0, 3).map((a) => a.label).join(", ")}` : "",
    worst: w.worst && known.length > 4 ? `${w.worst}: ${known.slice(-2).reverse().map((a) => a.label).join(", ")}` : "",
  };
}
