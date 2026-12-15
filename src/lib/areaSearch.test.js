import { describe, expect, it } from "vitest";
import { matchParts, noAreaMatch, searchAreas } from "./areaSearch";

// Bengaluru's live list (2026-12-15), HSR Extension back on.
const BLR = ["BTM", "Bannerghatta Rd", "Bellandur", "Electronic City", "HSR", "HSR Extension", "Harlur Road", "Hebbal", "Hoodi", "Hosa Road",
  "ITI Layout", "Indiranagar", "JP Nagar", "Jayanagar", "KADUBESANAHALLI", "Kaggadasapura", "Kasavanahalli", "Koramangala", "Kudlu Gate",
  "Kudlu Road", "Mahadevpura", "Marathahalli", "Rajajinagar", "Sarjapur", "Silver County Road", "Whitefield", "Yelahanka"];
const GGN = ["Cyber City", "DLF Phase 1", "DLF Phase 2", "Golf Course Extension Road", "Golf Course Road", "MG Road", "Sector 4", "Sector 42", "Sector 43",
  "Sector 52A", "Sohna Road"];
const MUM = ["Andheri East", "Andheri West", "Bandra West", "Goregaon East", "Powai", "Vile Parle"];

describe("searchAreas", () => {
  it("'hsr': HSR first, then HSR Extension, and nothing unrelated", () =>
    expect(searchAreas("hsr", BLR)).toEqual(["HSR", "HSR Extension"]));
  it("as you type: one letter already ranks starts-with first", () => {
    expect(searchAreas("h", BLR).slice(0, 4)).toEqual(["HSR", "Hoodi", "Hebbal", "Hosa Road"]);
    expect(searchAreas("hrs", BLR)[0]).toBe("HSR");
    expect(searchAreas("hs", BLR)).toEqual(["HSR", "HSR Extension"]);
  });
  it("case and spaces don't matter", () => {
    expect(searchAreas("  HSR ", BLR)[0]).toBe("HSR");
    expect(searchAreas("jpnagar", BLR)[0]).toBe("JP Nagar");
    expect(searchAreas("sector43", GGN)).toEqual(["Sector 43"]);
  });
  it("starts-with beats a later word, which beats inside a word", () => {
    expect(searchAreas("road", BLR)).toEqual(["Harlur Road", "Hosa Road", "Kudlu Road", "Silver County Road"]);
    expect(searchAreas("nagar", BLR)).toEqual(["JP Nagar", "Jayanagar", "Indiranagar", "Rajajinagar"]);
    expect(searchAreas("west", MUM)).toEqual(["Andheri West", "Bandra West"]);
  });
  it("numbers find sectors: '4' → Sector 4 before Sector 42", () =>
    expect(searchAreas("4", GGN)).toEqual(["Sector 4", "Sector 42", "Sector 43"]));
  it("initials and common short names", () => {
    expect(searchAreas("gcr", GGN)[0]).toBe("Golf Course Road");
    expect(searchAreas("gcer", GGN)[0]).toBe("Golf Course Extension Road");
    expect(searchAreas("ecity", BLR)).toEqual(["Electronic City"]);
    expect(searchAreas("wf", BLR)[0]).toBe("Whitefield");
    expect(searchAreas("hsr layout", BLR)[0]).toBe("HSR");
  });
  it("a longer place name finds the list's area inside it", () =>
    expect(searchAreas("hsr layout sector 2", BLR)).toContain("HSR"));
  it("typos still find it", () => {
    expect(searchAreas("hrs", BLR)[0]).toBe("HSR");
    expect(searchAreas("koramangla", BLR)).toEqual(["Koramangala"]);
    expect(searchAreas("whitfield", BLR)).toEqual(["Whitefield"]);
    expect(searchAreas("marathalli", BLR)).toEqual(["Marathahalli"]);
  });
  it("nothing for nonsense, or for an empty box", () => {
    expect(searchAreas("zzqx", BLR)).toEqual([]);
    expect(searchAreas("", BLR)).toEqual([]);
  });
  it("only the list it is given: another city's area is never offered", () => {
    expect(searchAreas("powai", BLR)).toEqual([]);
    expect(searchAreas("andheri", BLR)).toEqual([]);
  });
  it("leaves out picked ones and repeats, and keeps to the limit", () => {
    expect(searchAreas("hsr", BLR, { exclude: ["HSR"] })).toEqual(["HSR Extension"]);
    expect(searchAreas("hsr", [...BLR, "HSR"])).toEqual(["HSR", "HSR Extension"]);
    expect(searchAreas("k", BLR, { limit: 3 })).toHaveLength(3);
  });
  it("is quick: every city's areas (300 names), typo and all, in a few ms a key", () => {
    const many = Array.from({ length: 300 }, (_, i) => `${BLR[i % BLR.length]} ${i}`);
    searchAreas("k", many); // first run readies the names
    const t = performance.now();
    for (let i = 0; i < 100; i += 1) { searchAreas("koramangla", many); searchAreas("hsr", many); }
    expect((performance.now() - t) / 200).toBeLessThan(5);
  });
});

describe("helpers", () => {
  it("noAreaMatch names the city", () =>
    expect(noAreaMatch("xyz", "Bangalore")).toBe("No area called “xyz” in Bangalore — pick the closest one."));
  it("matchParts splits around the typed text", () => {
    expect(matchParts("HSR Extension", "ext")).toEqual(["HSR ", "Ext", "ension"]);
    expect(matchParts("HSR", "zz")).toEqual(["HSR", "", ""]);
  });
});
