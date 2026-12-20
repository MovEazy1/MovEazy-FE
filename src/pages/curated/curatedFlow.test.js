import { describe, expect, it } from "vitest";
import { askMessage, nextOpen, splitAnswers } from "./curatedFlow";

const ids = ["a", "b", "c", "d"];
const L = (id, more = {}) => ({ id, bhk: "2 BHK", location: "HSR Layout", monthlyRent: 45000, ...more });

describe("where a list opens", () => {
  it("on the first flat with no answer, then the next after each answer", () => {
    expect(nextOpen(ids, {})).toBe(0);
    expect(nextOpen(ids, { a: "liked", b: "disliked" })).toBe(2);
    expect(nextOpen(ids, { a: "liked", c: "liked" }, 2)).toBe(3);
  });
  it("goes round to one passed by, and is over when all are answered", () => {
    expect(nextOpen(ids, { b: "liked", c: "liked", d: "disliked" }, 3)).toBe(0);
    expect(nextOpen(ids, { a: "liked", b: "liked", c: "visit_scheduled", d: "disliked" }, 3)).toBe(-1);
    expect(nextOpen([], {})).toBe(-1);
  });
  it("a flat only sent so far is not an answer", () => {
    expect(nextOpen(ids, { a: "shared", b: "shortlisted" })).toBe(0);
  });
});

describe("the summary", () => {
  const flats = ids.map((id) => L(id));
  it("liked flats with visits first, soonest first; skipped apart", () => {
    const { liked, skipped } = splitAnswers(flats, { a: "liked", b: "disliked", c: "visit_scheduled", d: "visit_scheduled" },
      { c: { slot_at: "2026-12-24T05:30:00Z", status: "booked" }, d: { slot_at: "2026-12-22T05:30:00Z", status: "booked" } });
    expect(liked.map((l) => l.id)).toEqual(["d", "c", "a"]);
    expect(skipped.map((l) => l.id)).toEqual(["b"]);
  });
  it("asks MovEazy with the flats in the message", () => {
    const text = askMessage("visits", { name: "Ravi", liked: [L("MZ-1", { code: "BLR-HSR-00142" }), L("MZ-2")] });
    expect(text).toContain("This is Ravi.");
    expect(text).toContain("1. 2 BHK in HSR Layout, ₹45,000 (BLR-HSR-00142)");
    expect(text).toContain("2. 2 BHK in HSR Layout, ₹45,000 (MZ-2)");
    expect(askMessage("more")).toContain("didn't like");
  });
});
