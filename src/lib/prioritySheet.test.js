import { describe, expect, it, vi } from "vitest";

vi.mock("./supabase", () => ({ isSupabaseConfigured: false, supabase: null }));
const {
  NO_FILTERS, anyFilter, budgetText, byBudget, dayColumns, dayText, daysSince, flatsMessage, groupDays, helloMessage, hotFor, isDone, parseAreas, parseBudget,
  parseFlatTypes, passes, searchFlats, sheetStatus, topBudget, weekBucket, weekLabel, weekOf,
} = await import("./prioritySheet");

const NOW = new Date("2026-12-19T15:00:00").getTime();
const ago = (days) => new Date(NOW - days * 864e5).toISOString();

describe("status", () => {
  it("shows what was picked on the sheet, else reads the CRM's", () => {
    expect(sheetStatus({ status: "visit_pending", sheet_status: "negotiating" })).toBe("negotiating");
    expect(sheetStatus({ status: "visit_pending" })).toBe("visit_booked");
    expect(sheetStatus({ status: "shared", last_outcome: "not_picked" })).toBe("flats_shared");
    expect(sheetStatus({ status: "dnp" })).toBe("not_picked");
    expect(sheetStatus({ status: "fresh", last_outcome: "call_later" })).toBe("talked");
    expect(sheetStatus({ status: "fresh" })).toBe("new");
  });
  it("a finished client is finished whatever was picked before, and leaves the main sheet", () => {
    expect(sheetStatus({ status: "closed_by_us", sheet_status: "token_paid" })).toBe("closed");
    expect(sheetStatus({ status: "closed_outside" })).toBe("found_elsewhere");
    expect(sheetStatus({ status: "shared", temperature: "ice" })).toBe("not_interested");
    expect([{ status: "closed_by_us" }, { status: "fresh", temperature: "ice" }, { status: "fresh" }].map(isDone)).toEqual([true, true, false]);
  });
});

describe("came in", () => {
  it("counts weeks from the day they arrived", () => {
    expect([0, 6.9, 7, 13.9, 14, 21, 27.9, 28, 60].map((d) => weekOf(ago(d), NOW))).toEqual([1, 1, 2, 2, 3, 4, 4, 5, 9]);
    expect([0, 8, 29].map((d) => weekBucket(ago(d), NOW))).toEqual(["1", "2", "older"]);
    expect(weekLabel(1)).toBe("1 week");
    expect(weekLabel(weekOf(null, NOW))).toBe("—");
  });
});

describe("typing in cells", () => {
  it("reads a budget the way people write it", () => {
    const b = (t) => { const r = parseBudget(t); return r && [r.budget_min, r.budget_max]; };
    expect(b("25k")).toEqual(["", 25000]);
    expect(b("₹25,000")).toEqual(["", 25000]);
    expect(b("25")).toEqual(["", 25000]);
    expect(b("20-25k")).toEqual([20000, 25000]);
    expect(b("20k to 25k")).toEqual([20000, 25000]);
    expect(b("20,000 - 25,000")).toEqual([20000, 25000]);
    expect(b("1.2L")).toEqual(["", 120000]);
    expect(b("Rs. 30000")).toEqual(["", 30000]);
    expect(b("")).toEqual(["", ""]);
    for (const bad of ["abc", "25k-20k", "1-2-3", "-", "99999999"]) expect(b(bad)).toBe(null);
  });
  it("writes it back", () => {
    expect(budgetText({ min: 20000, max: 25000 })).toBe("₹20,000 – ₹25,000");
    expect(budgetText({ max: 25000 })).toBe("₹25,000");
    expect(budgetText({})).toBe("");
  });
  it("reads flat types", () => {
    expect(parseFlatTypes("1 bhk")).toEqual(["1 BHK"]);
    expect(parseFlatTypes("2/3BHK")).toEqual(["2 BHK", "3 BHK"]);
    expect(parseFlatTypes("1rk, 1 bhk")).toEqual(["1 RK", "1 BHK"]);
    expect(parseFlatTypes("3")).toEqual(["3 BHK"]);
    expect(parseFlatTypes("villa")).toEqual(["Villa"]);
    expect(parseFlatTypes(" ")).toEqual([]);
    expect(parseFlatTypes("big one")).toBe(null);
    expect(parseFlatTypes("25 bhk")).toBe(null);
  });
  it("uses the area list's spelling", () => {
    expect(parseAreas("hsr,  koramangala , HSR, New Place", ["HSR", "Koramangala"])).toEqual(["HSR", "Koramangala", "New Place"]);
  });
});

const flat = (id, flat_type, area, rent, extra = {}) => ({ property_id: id, flat_type, area, rent, city: "Bengaluru", status: "published", created_at: ago(1), ...extra });
const FLATS = [
  flat("A", "1 BHK", "HSR", 24000), flat("B", "1 BHK", "Whitefield", 24000), flat("C", "2 BHK", "HSR", 40000),
  flat("D", "1 BHK", "HSR", 25000, { status: "rented" }), flat("E", "1 BHK", "Andheri", 25000, { city: "Mumbai" }), flat("F", "1 BHK", "HSR", 25000),
];

describe("the Properties dropdown", () => {
  const hot = new Set(["A", "B", "C", "D", "E"]);
  const req = { localities: ["HSR"], budget_max: 25000, flat_types: ["1 BHK"] };
  it("offers live hot picks of their BHK and city, nearest first, already sent last", () => {
    expect(hotFor({ flats: FLATS, hot, city: "Bengaluru", flatTypes: ["1 BHK"], req }).map((x) => x.l.property_id)).toEqual(["A", "B"]);
    expect(hotFor({ flats: FLATS, hot, city: "Bengaluru", flatTypes: ["1 BHK"], req, sent: new Map([["A", 5]]) }).map((x) => x.l.property_id)).toEqual(["B", "A"]);
  });
  it("offers every BHK when they haven't said one", () => {
    expect(hotFor({ flats: FLATS, hot, city: "Bengaluru", flatTypes: [], req: {} })).toHaveLength(3);
  });
  it("searches every live flat of the city", () => {
    const ids = (query) => searchFlats({ flats: FLATS, city: "Bengaluru", query }).map((l) => l.property_id);
    expect(ids("hsr 1 bhk")).toEqual(["A", "F"]);
    expect(ids("1bhk whitefield")).toEqual(["B"]);
    expect(ids("40000")).toEqual(["C"]);
    expect(ids("andheri")).toEqual([]);
    expect(ids(" ")).toEqual([]);
  });
});

describe("the WhatsApp message", () => {
  it("numbers the flats and ends with one link", () => {
    expect(flatsMessage({ name: "Harish K", flats: [FLATS[0], FLATS[2]], link: "https://x/y" })).toBe(
      "Hi Harish, here are 2 homes for you:\n\n1. 1 BHK in HSR - ₹24,000\n2. 2 BHK in HSR - ₹40,000\n\nSee photos and like your favourites:\nhttps://x/y");
  });
  it("reads right for one flat, and for nobody's name", () => {
    expect(flatsMessage({ name: "", flats: [FLATS[0]], link: "L" })).toMatch(/^Hi, here is a home for you:\n\n1\. 1 BHK in HSR/);
  });
  it("says hello differently the first time", () => {
    expect(helloMessage({ name: "Asha", agent: "Riya", areas: ["HSR"], fresh: true })).toContain("looking for a home in HSR. Is now");
    expect(helloMessage({ name: "Asha", agent: "Riya", areas: [], fresh: true })).toContain("looking for a home. Is now");
    expect(helloMessage({ name: "Asha", agent: "Riya", fresh: false })).toContain("still looking");
  });
});

describe("day columns", () => {
  it("runs from today backwards", () => {
    expect(dayColumns(3, NOW).map((d) => d.key)).toEqual(["2026-12-19", "2026-12-18", "2026-12-17"]);
    expect(dayColumns(3, NOW).map((d) => d.label)).toEqual(["Today", "Yesterday", "17 Dec"]);
    expect(daysSince(3, NOW).getTime()).toBe(new Date("2026-12-17T00:00:00").getTime());
  });
  const a = (type, meta = {}, actor_email = "riya@x") => ({ client_id: "c", type, meta, actor_email, created_at: ago(0) });
  it("says what the team did, in a few words", () => {
    expect(dayText([a("call", { outcome: "talked" }), a("whatsapp", { property_ids: ["A", "B"] })])).toBe("Talked · 2 flats");
    expect(dayText([a("whatsapp", { property_ids: ["A", "B"] }), a("whatsapp", { property_ids: ["B", "C"] })])).toBe("3 flats");
    expect(dayText([a("call", { outcome: "flats_shared" }), a("whatsapp", { property_ids: ["A"] })])).toBe("1 flat");
    expect(dayText([a("status", { sheet_status: "negotiating" })])).toBe("Negotiating");
    expect(dayText([a("note")])).toBe("Note");
    expect(dayText([a("call")])).toBe("Called");
  });
  it("leaves out what the client, the site or a broker partner did", () => {
    expect(dayText([a("partner", { property_ids: ["A"] }, "broker@x")])).toBe("");
    expect(dayText([a("system", {}, ""), a("visit", {}, "system")])).toBe("");
    expect(dayText()).toBe("");
  });
  it("groups by client and day", () => {
    const m = groupDays([a("call"), { ...a("note"), created_at: ago(1) }]);
    expect([...m.get("c").keys()]).toEqual(["2026-12-19", "2026-12-18"]);
  });
});

describe("filters", () => {
  const row = { c: { name: "Harish", phone: "9677010469", note: "" }, fresh: true, came: "1", status: "new", types: ["1"], areas: ["HSR"], who: "", due: "overdue" };
  const f = (p) => ({ ...NO_FILTERS, ...p });
  it("any tick within a group, every group together", () => {
    expect(passes(row, f({ came: ["1", "2"], types: ["1"] }))).toBe(true);
    expect(passes(row, f({ came: ["1"], types: ["2"] }))).toBe(false);
    expect(passes({ ...row, fresh: false }, f({ fresh: true }))).toBe(false);
    expect(passes(row, f({ who: ["none"] }))).toBe(true);
    expect(passes({ ...row, areas: [] }, f({ areas: ["none"] }))).toBe(true);
  });
  it("a budget of 25k+ reads the top of their budget", () => {
    const at = (min, max, pick) => passes({ ...row, budget: topBudget({ min, max }) }, f({ budget: [pick] }));
    expect(at(20000, 25000, "25000")).toBe(true);
    expect(at(20000, 24000, "25000")).toBe(false);
    expect(at("", "60000", "25000")).toBe(true);
    expect(at(30000, null, "25000")).toBe(true);
    expect(at(null, null, "25000")).toBe(false);
    expect(at(null, null, "none")).toBe(true);
    expect(at(null, 25000, "none")).toBe(false);
    expect(passes({ ...row, budget: 30000 }, f({ budget: ["25000"], types: ["2"] }))).toBe(false);
    expect(anyFilter(f({ budget: ["25000"] }))).toBe(true);
  });
  it("sorts by budget with the ones who haven't said one last", () => {
    const sorted = (low) => [0, 25000, 90000, 40000].map((budget) => ({ budget })).sort(byBudget(low)).map((r) => r.budget);
    expect(sorted(false)).toEqual([90000, 40000, 25000, 0]);
    expect(sorted(true)).toEqual([25000, 40000, 90000, 0]);
  });
  it("finds by name, or by number without showing it", () => {
    expect(passes(row, f({ q: "hari" }))).toBe(true);
    expect(passes(row, f({ q: "96770" }))).toBe(true);
    expect(passes(row, f({ q: "zz" }))).toBe(false);
  });
  it("knows when something is on", () => {
    expect(anyFilter(NO_FILTERS)).toBe(false);
    expect(anyFilter(f({ due: ["today"] }))).toBe(true);
  });
});
