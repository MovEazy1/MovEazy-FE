/**
 * How well a flat fits one lead's weightage (their rental-guide priorities,
 * as their likes and dislikes have tuned them) — for the CRM's flat
 * matching. The flat's own facts score the flat factors; the guide's profile
 * of its area scores the area ones; their offices give a straight-line
 * commute estimate. → { score 0–100, strong: [labels] }.
 */
import { factorLabel, flatScores, weightedFlatScore } from "./factors";

const R = 6371;
const rad = (d) => (d * Math.PI) / 180;
const km = (a, b, c, d) => 2 * R * Math.asin(Math.sqrt(Math.sin(rad(c - a) / 2) ** 2 + Math.cos(rad(a)) * Math.cos(rad(c)) * Math.sin(rad(d - b) / 2) ** 2));
const SPEED = { car: 17, bike: 22, metro: 20, shuttle: 15 };

/** The guide area a flat sits in: the nearest within reach, else one named like it. */
export function areaOf(listing, areas) {
  const lat = Number(listing?.latitude ?? listing?.lat);
  const lng = Number(listing?.longitude ?? listing?.lng);
  let best = null;
  if (Number.isFinite(lat) && Number.isFinite(lng) && lat && lng) {
    let d = Infinity;
    for (const a of areas || []) {
      const x = km(lat, lng, a.lat, a.lng);
      if (x <= (Number(a.km) || 1.2) + 1.5 && x < d) { d = x; best = a; }
    }
  }
  if (!best && listing?.area) {
    const name = String(listing.area).toLowerCase();
    best = (areas || []).filter((a) => name.includes(a.label.toLowerCase()) || a.label.toLowerCase().includes(name))
      .sort((x, y) => y.label.length - x.label.length)[0] || null;
  }
  return best;
}

/** guide: { weights, levels, budget, people: [{ lat, lng, mode, limit }], areas }. */
export function guideFit(listing, guide) {
  if (!guide?.weights) return null;
  const lat = Number(listing?.latitude ?? listing?.lat);
  const lng = Number(listing?.longitude ?? listing?.lng);
  let strain = null;
  if (Number.isFinite(lat) && lat) {
    for (const p of guide.people || []) {
      if (!Number.isFinite(p?.lat)) continue;
      const minutes = (km(lat, lng, p.lat, p.lng) * 1.4 / (SPEED[p.mode] || 17)) * 60;
      strain = Math.max(strain ?? 0, minutes / Math.max(5, Number(p.limit) || 45));
    }
  }
  const scores = flatScores(listing, { area: areaOf(listing, guide.areas), budget: guide.budget, commuteStrain: strain });
  const score = weightedFlatScore(guide.weights, scores);
  const strong = Object.keys(guide.weights)
    .filter((k) => (guide.weights[k] || 0) >= 8 && (scores[k] ?? 0) >= 0.75)
    .sort((a, b) => guide.weights[b] - guide.weights[a])
    .slice(0, 2)
    .map(factorLabel);
  return { score, strong };
}
