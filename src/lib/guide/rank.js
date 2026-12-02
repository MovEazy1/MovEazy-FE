/**
 * The finder's final step: every area scored for this person — their commute
 * there (from the engine), what they care about (weights × the area's
 * profile), the typical rent for their flat type against their budget — and
 * the "worth a stretch" areas: better on what they care about, if they'd
 * ride a few minutes longer or pay a little more.
 */
import { MUST, areaMatch, areaScores, factorLabel, metroScore } from "./factors";
import { metres } from "./engine";
import { rentFor } from "./plan";

/** "3 BHK" → 3 (1 RK counts as 1). */
export const bhkNumber = (bhk) => {
  const m = /([1-4])/.exec(String(bhk || ""));
  return m ? Math.min(3, Number(m[1])) : 2;
};

/**
 * The typical rent for a flat type in an area, from the CRM standard rents:
 * a society flat when gated societies matter to them (and one is known), an
 * independent one otherwise. → { value, kind: "society"|"independent", maintenance } or null.
 */
export function areaRent(rents, label, bhk, wantsSociety) {
  const row = rentFor(rents, label);
  if (!row) return null;
  const n = bhkNumber(bhk);
  const soc = n >= 2 ? row[`s${n}`] : null;
  const ind = row[`r${n}`];
  const pick = wantsSociety ? (soc ? ["society", soc] : ind ? ["independent", ind] : null) : (ind ? ["independent", ind] : soc ? ["society", soc] : null);
  if (!pick) return null;
  return { kind: pick[0], value: pick[1], maintenance: pick[0] === "society" ? row.maintenance || null : null, society: soc || null, independent: ind || null };
}

/** Nearest open metro station (km) to a spot, for the metro factor. */
export function nearestMetroKm(lines, when, lat, lng) {
  let best = Infinity;
  for (const l of lines || []) {
    if (!(l.status === "open" || (when && l.opens && l.opens <= when))) continue;
    for (const [, y, x] of l.stations) best = Math.min(best, metres(lat, lng, y, x) / 1000);
  }
  return Number.isFinite(best) ? best : null;
}

/**
 * Every area for this person, best first.
 * minsByKey: { areaKey: [{ worst, am, pm } per person] } from the engine.
 */
export function rankAreasFor({ areas, minsByKey, people, weights, levels, rents, bhk, budget, metro, when }) {
  const wantsSociety = (levels?.society ?? 0) >= 2;
  return (areas || []).map((a) => {
    const mins = minsByKey?.[a.key] || null;
    const strain = mins ? mins.reduce((s, m, k) => Math.max(s, m.worst / Math.max(5, Number(people[k]?.limit) || 45)), 0) : null;
    const rent = areaRent(rents, a.label, bhk, wantsSociety);
    const metroKm = nearestMetroKm(metro, when, a.lat, a.lng);
    const scores = areaScores(a, { strain, rent: rent?.value ?? null, budget, metroKm });
    const match = areaMatch(weights, scores, levels);
    const noCommute = areaMatch({ ...weights, commute: 0, budget: 0 }, scores, levels);
    return { ...a, profileScores: a.scores, mins, strain, rent, metroKm, scores, match, fit: noCommute.score };
  }).sort((x, y) => y.match.score - x.match.score || (x.strain ?? 9) - (y.strain ?? 9));
}

const up5 = (m) => Math.ceil(m / 5) * 5;
const up1k = (r) => Math.ceil(r / 1000) * 1000;

/**
 * Up to 3 areas that suit what they care about better than their #1 — apart
 * from the commute or the rent — if they'd ride a little longer or pay a
 * little more; each says exactly how much. → [{ area, extraMin, extraRent, why }]
 */
export function stretchOptions(ranked, { people, budget, levels, maxMin = 25, maxRentShare = 0.3 }) {
  if (!ranked?.length) return [];
  const first = ranked[0];
  const out = [];
  for (const a of [...ranked.slice(1)].sort((x, y) => y.fit - x.fit)) {
    if (!a.mins || a.fit < first.fit + 3) continue;
    const extraMin = a.strain > 1 ? up5(Math.max(...a.mins.map((m, k) => m.worst - (Number(people[k]?.limit) || 45)))) : 0;
    const extraRent = budget > 0 && a.rent?.value > budget ? up1k(a.rent.value - budget) : 0;
    if (!Number.isFinite(extraMin) || extraMin > maxMin || extraRent > budget * maxRentShare) continue;
    if (!extraMin && !extraRent) continue;
    // What it does better than their #1, in their own words.
    const why = Object.keys(a.scores)
      .filter((k) => k !== "commute" && k !== "budget" && (levels?.[k] ?? 0) >= 2 && (a.scores[k] ?? 0) > (first.scores[k] ?? 0) + 0.15)
      .sort((x, y) => (levels[y] ?? 0) - (levels[x] ?? 0))
      .slice(0, 2)
      .map((k) => factorLabel(k).toLowerCase());
    out.push({ area: a, extraMin, extraRent, why });
    if (out.length >= 3) break;
  }
  return out;
}

/** The factors an area does best and worst on, of those the person weighs → { good: [key], bad: [key] }. */
export function highlights(area, weights, levels) {
  const keys = Object.keys(area.scores).filter((k) => (weights?.[k] || 0) > 0 && area.scores[k] !== null && area.scores[k] !== undefined && k !== "commute");
  const good = keys.filter((k) => area.scores[k] >= 0.7).sort((a, b) => (weights[b] || 0) - (weights[a] || 0)).slice(0, 3);
  const bad = keys.filter((k) => area.scores[k] < 0.4 && ((levels?.[k] ?? 0) >= 2 || area.match.misses.includes(k))).sort((a, b) => (weights[b] || 0) - (weights[a] || 0)).slice(0, 2);
  return { good, bad, missesMust: area.match.misses.filter((k) => levels?.[k] === MUST) };
}

export { metroScore };
