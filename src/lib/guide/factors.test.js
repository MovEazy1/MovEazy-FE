import { describe, expect, it } from "vitest";
import {
  AREA_KEYS, FACTOR_KEYS, MUST, MUST_FLOOR, areaMatch, areaScores, biggestMoves, budgetScore, commuteScore, defaultLevels,
  flatScores, fromPicks, learn, PICK_KEYS, reasonFactors, rebalance, roundTo, savedPicks, weightedFlatScore, weightsFromLevels,
} from "./factors";

const total = (w) => Object.values(w).reduce((s, v) => s + v, 0);

describe("weights", () => {
  it("levels become % weights that add to 100", () => {
    const w = weightsFromLevels(defaultLevels());
    expect(total(w)).toBe(100);
    expect(w.commute).toBeGreaterThan(w.cafes);
    expect(w.metro).toBe(0);
    // The same numbers the database starts everyone from (guide_default_weights).
    expect(w).toEqual({ commute: 12, budget: 11, society: 4, safety: 11, cafes: 4, walk: 4, traffic: 4, quiet: 4, green: 4, metro: 0, schools: 0, light: 11, space: 4, looks: 4, furnished: 4, utilities: 11, parking: 4, balcony: 4, pets: 0 });
  });
  it("a must-have weighs twice an important one", () => {
    const w = weightsFromLevels({ ...Object.fromEntries(FACTOR_KEYS.map((k) => [k, 0])), commute: 3, society: 2 });
    expect(w.commute).toBe(67);
    expect(w.society).toBe(33);
  });
  it("all 'don't care' still gives an even split of the area factors", () => {
    const w = weightsFromLevels(Object.fromEntries(FACTOR_KEYS.map((k) => [k, 0])));
    expect(total(w)).toBe(100);
    expect(AREA_KEYS.every((k) => w[k] > 0)).toBe(true);
    expect(w.looks).toBe(0);
  });
  it("families start with schools as important", () => {
    expect(defaultLevels("family").schools).toBe(2);
    expect(defaultLevels("solo").schools).toBe(0);
  });
  it("raising one factor lowers the others in proportion; the total stays 100", () => {
    const w = weightsFromLevels(defaultLevels());
    const r = rebalance(w, "commute", 40);
    expect(r.commute).toBe(40);
    expect(total(r)).toBe(100);
    expect(r.budget).toBeLessThan(w.budget);
    expect(r.metro).toBe(0); // zero stays zero
    expect(Math.abs(r.budget / r.cafes - w.budget / w.cafes)).toBeLessThan(0.5); // proportions kept
  });
  it("taking a factor to 100 zeroes the rest; to 0 shares it out", () => {
    const w = weightsFromLevels(defaultLevels());
    expect(rebalance(w, "commute", 100)).toMatchObject({ commute: 100, budget: 0 });
    const z = rebalance(w, "commute", 0);
    expect(z.commute).toBe(0);
    expect(total(z)).toBe(100);
  });
  it("roundTo keeps whole numbers", () => {
    expect(roundTo({ a: 1, b: 1, c: 1 })).toEqual({ a: 34, b: 33, c: 33 });
  });
});

describe("scores", () => {
  it("commute and budget", () => {
    expect(commuteScore(0.5)).toBe(1);
    expect(commuteScore(1.6)).toBe(0);
    expect(commuteScore(1)).toBeCloseTo(0.545, 2);
    expect(budgetScore(60000, 70000)).toBe(1);
    expect(budgetScore(91000, 70000)).toBe(0);
    expect(budgetScore(0, 70000)).toBeNull();
  });
  it("an area's profile becomes 0–1 scores", () => {
    const s = areaScores({ scores: { cafes: 5, walk: 1, traffic: 3 }, societies: 30 }, { strain: 0.8, rent: 70000, budget: 70000, metroKm: 0.5 });
    expect(s).toMatchObject({ cafes: 1, walk: 0, traffic: 0.5, society: 1, budget: 1, metro: 1 });
    expect(s.safety).toBeNull();
  });
  it("areas rank by what the person weighs; a failed must-have is flagged and pulled down", () => {
    const levels = { ...defaultLevels(), society: MUST };
    const w = weightsFromLevels(levels);
    const hsr = areaScores({ scores: { cafes: 5, walk: 4, safety: 4 }, societies: 3 }, { strain: 0.6 });
    const silver = areaScores({ scores: { cafes: 2, walk: 2, safety: 4 }, societies: 25 }, { strain: 0.8 });
    const a = areaMatch(w, hsr, levels);
    const b = areaMatch(w, silver, levels);
    expect(a.misses).toEqual(["society"]);
    expect(b.misses).toEqual([]);
    expect(b.score).toBeGreaterThan(a.score);
  });
});

describe("must-haves", () => {
  it("a must-have commute is missed as soon as anyone is over their limit; a must-have rent as soon as it's over budget", () => {
    const levels = { ...defaultLevels(), commute: MUST, budget: MUST };
    const w = weightsFromLevels(levels);
    expect(areaMatch(w, areaScores({}, { strain: 1.05, rent: 70000, budget: 72000 }), levels).misses).toEqual(["commute"]);
    expect(areaMatch(w, areaScores({}, { strain: 0.9, rent: 75000, budget: 72000 }), levels).misses).toEqual(["budget"]);
    expect(areaMatch(w, areaScores({}, { strain: 1, rent: 72000, budget: 72000 }), levels).misses).toEqual([]);
  });
});

describe("flats and learning", () => {
  const big = { rent: 70000, flat_type: "3 BHK", furnishing: "Fully furnished", area_sqft: 1900, amenities: ["Gated Society", "Gym", "Power Backup", "Covered Parking", "Balcony", "Good Sunlight", "Modular Kitchen"] };
  const small = { rent: 30000, flat_type: "2 BHK", furnishing: "Unfurnished", area_sqft: 700, amenities: [], house_rules: ["No pets"] };
  it("a flat's facts become scores", () => {
    const s = flatScores(big, { budget: 75000 });
    expect(s).toMatchObject({ society: 1, light: 0.9, furnished: 1, utilities: 1, parking: 1, balcony: 1, budget: 1 });
    expect(s.space).toBeGreaterThan(0.9);
    const t = flatScores(small, {});
    expect(t.space).toBe(0);
    expect(t.pets).toBe(0);
    expect(t.light).toBeNull();
    expect(weightedFlatScore(weightsFromLevels(defaultLevels()), s)).toBeGreaterThan(weightedFlatScore(weightsFromLevels(defaultLevels()), t));
  });
  it("a like moves weight towards what the flat is good at, a few points at most, total 100", () => {
    const w = weightsFromLevels(defaultLevels());
    const area = { scores: { cafes: 5, walk: 2, traffic: 1, quiet: 2, safety: 4 }, societies: 2 };
    const { weights, delta } = learn(w, flatScores(big, { budget: 75000, area }), "like");
    expect(total(weights)).toBe(100);
    const moved = FACTOR_KEYS.reduce((s, k) => s + Math.abs(weights[k] - w[k]), 0);
    expect(moved).toBeGreaterThan(0);
    expect(moved).toBeLessThanOrEqual(10);
    expect(Object.keys(delta).length).toBeGreaterThan(0);
  });
  it("a dislike with a reason adds weight to that factor", () => {
    const w = weightsFromLevels(defaultLevels());
    const { weights } = learn(w, flatScores(small, {}), "dislike", ["size_small"]);
    expect(weights.space).toBeGreaterThan(w.space);
    expect(total(weights)).toBe(100);
  });
  it("a must-have never drops below the floor", () => {
    const levels = { ...defaultLevels(), pets: MUST };
    const w = rebalance(weightsFromLevels(levels), "pets", 5);
    const { weights } = learn(w, flatScores(big, {}), "like", [], levels);
    expect(weights.pets).toBeGreaterThanOrEqual(MUST_FLOOR - 1);
  });
  it("reasons map to factors", () => {
    expect(reasonFactors(["size_small", "ventilation", "office_distance", "amenities", "Too noisy", "No covered parking", "Rent too high"]).sort())
      .toEqual(["budget", "commute", "light", "parking", "quiet", "society", "space"].sort());
  });
  it("biggest moves for the 'we learnt' note", () => {
    expect(biggestMoves({ space: 4, commute: 12 }, { space: 9, commute: 11 })).toEqual([{ key: "space", from: 4, to: 9 }, { key: "commute", from: 12, to: 11 }]);
  });
});

describe("top 3", () => {
  it("picks become weights that add to 100, 1st counting most", () => {
    const { levels, weights } = fromPicks(["society", "commute", "safety"]);
    expect(total(weights)).toBe(100);
    expect(weights.society).toBeGreaterThan(weights.commute);
    expect(weights.commute).toBeGreaterThan(weights.safety);
    expect(levels.society).toBe(2);
    expect(Object.values(levels).every((v) => v >= 0 && v <= 2)).toBe(true);
  });
  it("commute and rent keep a small base weight when not picked", () => {
    const { weights } = fromPicks(["cafes", "walk", "looks"]);
    expect(weights.commute).toBeGreaterThanOrEqual(6);
    expect(weights.budget).toBeGreaterThanOrEqual(6);
    expect(weights.cafes).toBeGreaterThan(weights.commute * 2);
  });
  it("order changes the weights", () => {
    expect(fromPicks(["commute", "budget", "society"]).weights).not.toEqual(fromPicks(["society", "commute", "budget"]).weights);
  });
  it("a family's schools count a little", () => {
    expect(fromPicks(["society", "commute", "safety"], "family").weights.schools).toBeGreaterThan(fromPicks(["society", "commute", "safety"]).weights.schools);
  });
  it("every tile is a real factor; a saved top 3 is read back only when valid", () => {
    expect(PICK_KEYS.every((k) => FACTOR_KEYS.includes(k))).toBe(true);
    expect(savedPicks({ picks: ["society", "commute", "safety"] })).toEqual(["society", "commute", "safety"]);
    expect(savedPicks({ picks: ["society", "commute", "safety"], mode: "advanced" })).toEqual(["society", "commute", "safety"]);
    expect(savedPicks({ picks: ["society", "society", "safety"] })).toBe(null);
    expect(savedPicks({ picks: ["society", "commute"] })).toBe(null);
    expect(savedPicks({})).toBe(null);
  });
});
