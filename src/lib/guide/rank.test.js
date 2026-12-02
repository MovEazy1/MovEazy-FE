import { describe, expect, it } from "vitest";
import { defaultLevels, weightsFromLevels, MUST } from "./factors";
import { areaRent, bhkNumber, highlights, rankAreasFor, stretchOptions } from "./rank";

const rents = [
  { area: "hsr", label: "HSR Layout", r1: 33000, r2: 59000, r3: 80000, s2: 65000, s3: 95000 },
  { area: "silver county", label: "Silver County Road", s3: 70000, maintenance: 6500 },
  { area: "hosa road", label: "Hosa Road", s3: 60000 },
];
const areas = [
  { key: "hsr", label: "HSR Layout", lat: 12.91, lng: 77.64, scores: { cafes: 5, walk: 4, safety: 4, traffic: 3, quiet: 3, green: 4 }, societies: 3 },
  { key: "silver", label: "Silver County Road", lat: 12.89, lng: 77.66, scores: { cafes: 2, walk: 2, safety: 4, traffic: 4, quiet: 4, green: 3 }, societies: 22 },
  { key: "hosaroad", label: "Hosa Road", lat: 12.87, lng: 77.66, scores: { cafes: 2, walk: 2, safety: 4, traffic: 3, quiet: 4, green: 3 }, societies: 18 },
  { key: "bellandur", label: "Bellandur", lat: 12.93, lng: 77.68, scores: { cafes: 3, walk: 2, safety: 4, traffic: 1, quiet: 3, green: 2 }, societies: 16 },
  { key: "ecity", label: "Electronic City", lat: 12.84, lng: 77.66, scores: { cafes: 3, walk: 2, safety: 4, traffic: 3, quiet: 3, green: 3 }, societies: 30 },
  { key: "panathur", label: "Panathur", lat: 12.93, lng: 77.71, scores: { cafes: 1, walk: 1, safety: 3, traffic: 1, quiet: 2, green: 2 }, societies: 2 },
];
const people = [{ label: "Me", limit: 40 }];
const m = (worst) => [{ worst, am: worst, pm: worst }];
const minsByKey = { hsr: m(25), silver: m(48), hosaroad: m(50), bellandur: m(30), ecity: m(70), panathur: m(35) };

describe("rents", () => {
  it("reads the right rent for the flat type, society first when societies matter", () => {
    expect(bhkNumber("3 BHK")).toBe(3);
    expect(bhkNumber("1 RK")).toBe(1);
    expect(areaRent(rents, "HSR Layout", "3 BHK", false)).toMatchObject({ kind: "independent", value: 80000 });
    expect(areaRent(rents, "HSR Layout", "3 BHK", true)).toMatchObject({ kind: "society", value: 95000 });
    expect(areaRent(rents, "Silver County Road", "3 BHK", false)).toMatchObject({ kind: "society", value: 70000, maintenance: 6500 });
    expect(areaRent(rents, "Whitefield", "2 BHK", true)).toBeNull();
  });
});

describe("ranking for a person", () => {
  it("someone who must have a gated society is steered to the society areas, HSR flagged", () => {
    const levels = { ...defaultLevels(), society: MUST };
    const weights = weightsFromLevels(levels);
    const ranked = rankAreasFor({ areas, minsByKey, people, weights, levels, rents, bhk: "3 BHK", budget: 72000, metro: [], when: "" });
    const hsr = ranked.find((a) => a.key === "hsr");
    expect(hsr.match.misses).toContain("society");
    expect(ranked.findIndex((a) => a.key === "bellandur")).toBeLessThan(ranked.findIndex((a) => a.key === "hsr"));
    expect(highlights(hsr, weights, levels).missesMust).toEqual(["society"]);
  });
  it("someone who cares about cafes and commute gets HSR first", () => {
    const levels = { ...defaultLevels(), cafes: MUST, commute: MUST, society: 0 };
    const weights = weightsFromLevels(levels);
    const ranked = rankAreasFor({ areas, minsByKey, people, weights, levels, rents, bhk: "3 BHK", budget: 85000, metro: [], when: "" });
    expect(ranked[0].key).toBe("hsr");
    expect(highlights(ranked[0], weights, levels).good).toContain("cafes");
  });
  it("suggests a stretch: a few more minutes for a better fit, saying exactly how many", () => {
    // Commute is a must; gated societies and quiet streets matter too.
    const levels = { ...defaultLevels(), commute: MUST, society: 2, quiet: 2 };
    const weights = weightsFromLevels(levels);
    const ranked = rankAreasFor({ areas, minsByKey, people, weights, levels, rents, bhk: "3 BHK", budget: 72000, metro: [], when: "" });
    expect(ranked.slice(0, 2).map((a) => a.key)).not.toContain("silver");
    const opts = stretchOptions(ranked, { people, budget: 72000, levels });
    expect(opts.length).toBeGreaterThan(0);
    const silver = opts.find((o) => o.area.key === "silver");
    expect(silver?.extraMin).toBe(10); // 48 min vs a 40 min limit → +10 (rounded up to 5)
    expect(silver?.extraRent).toBe(0);
    expect(opts.every((o) => o.extraMin <= 25)).toBe(true);
    expect(opts.some((o) => o.area.key === "ecity")).toBe(false); // +30 min is too far a stretch
  });
});
