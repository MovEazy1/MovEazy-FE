import { describe, expect, it } from "vitest";
import { MUST, defaultLevels, weightsFromLevels } from "./factors";
import { areaOf, guideFit } from "./leadFit";
import { scoreMatch } from "../inventoryMatch";

const areas = [
  { key: "hsr", label: "HSR Layout", lat: 12.9116, lng: 77.6389, km: 1.8, scores: { society: 2, cafes: 5, walk: 4, safety: 4 }, societies: 50 },
  { key: "silver", label: "Silver County Road", lat: 12.8925, lng: 77.664, km: 1, scores: { society: 5, cafes: 2, walk: 2, safety: 4, quiet: 4 }, societies: 19 },
];
const society = { property_id: "A", area: "Silver County Road", latitude: 12.893, longitude: 77.664, rent: 68000, flat_type: "3 BHK", furnishing: "Semi furnished", area_sqft: 1650, amenities: ["Gated Society", "Gym", "Swimming Pool", "Power Backup", "Covered Parking"] };
const independent = { property_id: "B", area: "HSR Layout", latitude: 12.912, longitude: 77.639, rent: 68000, flat_type: "3 BHK", furnishing: "Semi furnished", area_sqft: 1400, amenities: [] };

describe("a lead's weightage in flat matching", () => {
  const levels = { ...defaultLevels(), society: MUST, utilities: 3 };
  const guide = { weights: weightsFromLevels(levels), levels, budget: 70000, people: [{ lat: 12.93, lng: 77.69, mode: "car", limit: 45 }], areas };

  it("finds the flat's area", () => {
    expect(areaOf(society, areas).key).toBe("silver");
    expect(areaOf({ area: "HSR Layout, Sector 2" }, areas).key).toBe("hsr");
  });
  it("a lead who must have a gated society scores the society flat higher", () => {
    expect(guideFit(society, guide).score).toBeGreaterThan(guideFit(independent, guide).score);
    expect(guideFit(society, guide).strong).toContain("Gated society & amenities");
  });
  it("scoreMatch blends it in only when the lead has a weightage", () => {
    const req = { localities: ["HSR Layout", "Silver County Road"], budget_max: 70000, flat_types: ["3 BHK"] };
    const plainA = scoreMatch(society, req).score;
    const plainB = scoreMatch(independent, req).score;
    expect(plainA).toBe(plainB);
    const withA = scoreMatch(society, { ...req, guide }).score;
    const withB = scoreMatch(independent, { ...req, guide }).score;
    expect(withA).toBeGreaterThan(withB);
    expect(scoreMatch(society, { ...req, guide }).breakdown.priorities).toBeGreaterThan(0);
  });
});
