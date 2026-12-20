import { describe, expect, it } from "vitest";
import { addDays, dealAreas, dealKind, dealShareUrl, filterDeals, mondayOf, untilMidnightIst, weekLabel } from "./deals";

describe("deals", () => {
  it("puts each flat type in its Deal of the Day slot, like deal_kind() in SQL", () => {
    expect(dealKind("1 RK")).toBe("1rk");
    expect(dealKind("Studio")).toBe("1rk");
    expect(dealKind("1 BHK")).toBe("1bhk");
    expect(dealKind("2 BHK")).toBe("2bhk");
    expect(dealKind("3 BHK")).toBe("3bhk");
    expect(dealKind("4 BHK")).toBe("3bhk");
    expect(dealKind("Room in Preoccupied flat")).toBe(null);
    expect(dealKind("")).toBe(null);
  });
  it("filters by location and flat type together", () => {
    const d = (location, kind) => ({ kind, listing: { location } });
    const all = [d("Kasavanahalli", "1bhk"), d("HSR", "2bhk"), d("hsr ", "1bhk"), d("HSR", "2bhk"), d("BTM", "1bhk"), d("", "2bhk")];
    expect(dealAreas(all).map((a) => [a.label, a.n])).toEqual([["HSR", 3], ["BTM", 1], ["Kasavanahalli", 1]]);
    // Counts follow the picked types; the order doesn't move.
    expect(dealAreas(all, ["2bhk"]).map((a) => [a.label, a.n])).toEqual([["HSR", 2], ["BTM", 0], ["Kasavanahalli", 0]]);
    expect(filterDeals(all)).toHaveLength(6);
    expect(filterDeals(all, { areas: ["hsr"] })).toHaveLength(3);
    expect(filterDeals(all, { areas: ["hsr", "btm"], kinds: ["1bhk"] })).toHaveLength(2);
    expect(filterDeals(all, { areas: ["btm"], kinds: ["2bhk"] })).toHaveLength(0);
  });
  it("writes the week's dates", () => {
    expect(weekLabel("2026-11-09", "2026-11-15")).toBe("9–15 Nov");
    expect(weekLabel("2026-10-26", "2026-11-01")).toBe("26 Oct – 1 Nov");
  });
  it("finds Monday and moves days", () => {
    expect(mondayOf("2026-11-11")).toBe("2026-11-09");
    expect(mondayOf("2026-11-15")).toBe("2026-11-09");
    expect(mondayOf("2026-11-09")).toBe("2026-11-09");
    expect(addDays("2026-11-30", 1)).toBe("2026-12-01");
  });
  it("counts down to midnight IST", () => {
    // 18:30 UTC is midnight IST: one minute before is "1m".
    expect(untilMidnightIst(Date.UTC(2026, 10, 11, 18, 29))).toBe("1m");
    expect(untilMidnightIst(Date.UTC(2026, 10, 11, 12, 30))).toBe("6h 0m");
  });
  it("shares the flat's page on WhatsApp", () => {
    const url = dealShareUrl({ id: "MZ-AB12CD", title: "2 BHK in HSR", price: "₹30,000/mo" });
    expect(url.startsWith("https://wa.me/?text=")).toBe(true);
    expect(decodeURIComponent(url)).toContain("https://www.moveazy.co.in/property/MZ-AB12CD");
  });
});

describe("sharing the deals", () => {
  it("one general link per deals page, tagged with where it was sent from", async () => {
    const { dealLink, dealMessage } = await import("./deals");
    expect(dealLink("steal")).toBe("https://www.moveazy.co.in/find/steal-deals?utm_source=crm&utm_medium=whatsapp&utm_campaign=steal_deals");
    expect(dealLink("day")).toContain("/find/deal-of-the-day?");
    expect(dealMessage("steal", "Ravi Kumar")).toMatch(/^Hi Ravi, this week's Steal Deals/);
    expect(dealMessage("day")).toMatch(/^Hi, today's Deal of the Day/);
    expect(dealMessage("day")).toContain(dealLink("day"));
  });
});
