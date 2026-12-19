import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn(async () => ({ data: [{ property_id: "MZ-ASK001", code: "BLR-HSR-00007" }], error: null }));
vi.mock("./supabase", () => ({ supabase: { rpc: (...a) => rpc(...a) }, supabasePublic: null, isSupabaseConfigured: true }));
const { flatCode, flatId, isFlat, learnCodes, wantCodes, withCodes } = await import("./flatCodes");
const { matchesSearch: partnerSearch } = await import("./partnerFilters");
const { searchFlats } = await import("./prioritySheet");
const { matchesSearch: crmSearch } = await import("../pages/crm/propertyColumns");
const tick = () => new Promise((r) => setTimeout(r, 5));

beforeEach(() => rpc.mockClear());

describe("flat codes", () => {
  it("shows the code, else the id; and knows the id behind a code", () => {
    expect(flatCode("MZ-NEW001")).toBe("MZ-NEW001");
    learnCodes([{ property_id: "MZ-AAA111", code: "BLR-HSR-00142" }]);
    expect(flatCode("MZ-AAA111")).toBe("BLR-HSR-00142");
    expect(flatCode({ property_id: "MZ-X", code: "MUM-00001" })).toBe("MUM-00001");
    expect(flatId("blr-hsr-00142")).toBe("MZ-AAA111");
    expect(flatId("MZ-OTHER1")).toBe("MZ-OTHER1");
    expect(flatCode(null)).toBe("");
    expect(flatCode("2 BHK")).toBe("2 BHK");
  });
  it("asks once for the codes it lacks, together", async () => {
    wantCodes(["MZ-ASK001"]); wantCodes(["MZ-ASK001", "MZ-ASK002", "MZ-AAA111", "", null]);
    await tick();
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc.mock.calls[0][1].p_ids).toEqual(["MZ-ASK001", "MZ-ASK002"]);
    expect(flatCode("MZ-ASK001")).toBe("BLR-HSR-00007");
    wantCodes(["MZ-ASK001", "MZ-ASK002"]);
    await tick();
    expect(rpc).toHaveBeenCalledTimes(1);
  });
  it("a saved note reads with the code; unknown ids stay", () => {
    expect(withCodes("Booked a visit · MZ-AAA111 · 4 PM, MZ-ZZZ999")).toBe("Booked a visit · BLR-HSR-00142 · 4 PM, MZ-ZZZ999");
    expect(withCodes(null)).toBe("");
  });
  it("an empty ref is no flat", () => expect(isFlat({ property_id: "MZ-1" }, "")).toBe(false));
});

describe("searching by code", () => {
  const flat = { property_id: "MZ-AAA111", area: "HSR Layout", city: "Bengaluru", status: "published", rent: 142, flat_type: "2 BHK", title: "" };
  const other = { ...flat, property_id: "MZ-BBB222", code: "BLR-HSR-00143", rent: 30000 };
  const link = "https://www.moveazy.co.in/p/BLR-HSR-00142?utm_source=whatsapp";
  for (const q of ["BLR-HSR-00142", "blr-hsr-00142", link, "MZ-AAA111"]) {
    it(`finds only that flat everywhere: ${q}`, () => {
      expect([flat, other].filter((l) => partnerSearch(l, q))).toEqual([flat]);
      expect(searchFlats({ flats: [flat, other], city: "Bengaluru", query: q })).toEqual([flat]);
      expect([{ ...flat, code: "BLR-HSR-00142" }, other].filter((l) => crmSearch(l, q))).toHaveLength(1);
    });
  }
  it("the number alone works in the partner app, and rents still do", () => {
    expect([flat, other].filter((l) => partnerSearch(l, "00142"))).toEqual([flat]);
    expect([flat, other].filter((l) => partnerSearch(l, "2bhk hsr 30k"))).toEqual([other]);
  });
});
