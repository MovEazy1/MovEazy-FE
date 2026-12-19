import { describe, expect, it } from "vitest";
import {
  chainLabel, chainProblems, chainRole, chainSearchText, defaultShares, isDefaultSplit, moveazyPct, splitAmounts, withDefaultShares,
} from "./brokerSplit";

const b = (name, pct, over = {}) => ({ broker_id: name, name, phone: "9876543210", pct, ...over });

describe("the default split", () => {
  it("is 50/50, 30-40-30, 25 each and 20 each, with the owner's broker on 40", () => {
    expect(defaultShares(1)).toEqual([50]);
    expect(defaultShares(2)).toEqual([30, 40]);
    expect([0, 1, 2, 3, 4].map((n) => moveazyPct(withDefaultShares(Array(n).fill({}))))).toEqual([100, 50, 30, 25, 20]);
    expect(isDefaultSplit([b("A", 30), b("B", "40")])).toBe(true);
    expect(isDefaultSplit([b("A", 35), b("B", 40)])).toBe(false);
  });
});

describe("splitAmounts", () => {
  it("always adds up to the total", () => {
    expect(splitAmounts(40001, [b("A", 30), b("B", 40)])).toEqual({ brokers: [12000, 16000], moveazy: 12001 });
    expect(splitAmounts("30000", [])).toEqual({ brokers: [], moveazy: 30000 });
  });
  it("says nothing without a total", () => {
    expect(splitAmounts("", [b("A", 50)])).toEqual({ brokers: [null], moveazy: null });
  });
});

describe("chainProblems", () => {
  it("wants a broker, a real mobile and a sane split", () => {
    expect(chainProblems([b("A", 50)])).toEqual([]);
    expect(chainProblems([{ broker_id: "", pct: 50 }])).toEqual(["Broker 1"]);
    expect(chainProblems([b("A", 30), b("B", 40, { phone: "" })])).toEqual(["Broker 2's mobile"]);
    expect(chainProblems([b("A", "")])).toEqual(["Broker 1's %"]);
    expect(chainProblems([b("A", 60), b("B", 41)])).toEqual(["Brokerage split over 100%"]);
  });
});

describe("how a chain reads", () => {
  it("names Broker 1 and counts the rest", () => {
    expect(chainLabel([])).toBe("");
    expect(chainLabel([b("Ravi", 50)])).toBe("Ravi");
    expect(chainLabel([b("Ravi", 25), b("B", 25), b("C", 25)])).toBe("Ravi +2");
  });
  it("puts the last one with the owner", () => {
    expect(chainRole(0, 1)).toBe("In touch with us and the owner");
    expect([0, 1, 2].map((i) => chainRole(i, 3))).toEqual([
      "In touch with us", "Broker 1's contact", "Broker 2's contact · in touch with the owner"]);
  });
  it("is found by any name or number, however it is typed", () => {
    const text = chainSearchText([b("Ravi", 30), b("Meena", 40, { phone: "+91 90000 00001" })]);
    for (const q of ["ravi", "meena", "9000000001", "90000 00001", "+919000000001", "+91 98765 43210"]) expect(text).toContain(q);
  });
});
