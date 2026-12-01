import { describe, expect, it } from "vitest";
import net0 from "../../data/guide/bengaluru-net.json";
import base0 from "../../data/guide/bengaluru-base.json";
import {
  badness, bestSplit, carKmph, cellAt, chokeNodes, corridorLoad, decodeNet, dijkstra, hourFactor, hourOf,
  makeCity, mergeSettings, metroGraph, minutesAt, nearestNodes, personCells, rankAreas, twoGroupSplits,
} from "./engine";
import { brokerageBudget, decodePlan, encodePlan, googleMapsLink, inrShort, minutesLabel, newPerson, planSummary, rentFor } from "./plan";

/* A little city: a straight 10 km trunk road west→east (5 links of 2 km), every junction 0.018° apart. */
function tinyNet({ corridor = false, oneway = false } = {}) {
  const n = [];
  let pl = 0, pg = 0;
  for (let i = 0; i < 6; i++) {
    const la = Math.round(12.9 * 1e5);
    const lo = Math.round((77.5 + i * 0.0184) * 1e5);
    n.push(la - pl, lo - pg);
    pl = la; pg = lo;
  }
  const e = [];
  for (let i = 0; i < 5; i++) e.push(i, i + 1, 2000, 1 | (oneway ? 16 : 0) | ((corridor ? 1 : 0) << 5));
  return decodeNet({ n, e });
}
const tinyBase = (extra = {}) => ({
  corridors: [{ key: "trunk", name: "Trunk", peak: 10, hours: [[8, 11], [17, 21]] }],
  chokes: [],
  metro: [],
  offices: [],
  ...extra,
});

describe("hours", () => {
  it("reads times", () => {
    expect(hourOf("9:30")).toBe(9.5);
    expect(hourOf("6:30 pm")).toBe(18.5);
    expect(hourOf("12:00 am")).toBe(0);
    expect(hourOf(7.25)).toBe(7.25);
    expect(Number.isNaN(hourOf("soon"))).toBe(true);
  });
  it("the city is slowest in the evening rush, free at night", () => {
    expect(hourFactor(3)).toBe(1);
    expect(hourFactor(18.5)).toBeLessThan(hourFactor(13));
    expect(hourFactor(9)).toBeLessThan(hourFactor(12));
  });
  it("badness ramps in and out of a bad window", () => {
    const h = [[8, 11]];
    expect(badness(h, 9)).toBe(1);
    expect(badness(h, 7.5)).toBeCloseTo(0.5);
    expect(badness(h, 11.5)).toBeCloseTo(0.5);
    expect(badness(h, 6)).toBe(0);
    expect(badness(h, 13)).toBe(0);
  });
});

describe("network", () => {
  it("decodes nodes, roads and both directions of a two-way road", () => {
    const net = tinyNet();
    expect(net.nNodes).toBe(6);
    expect(net.m).toBe(5);
    expect(net.arcs).toBe(10);
    expect(net.lat[3]).toBeCloseTo(12.9, 5);
    expect(net.lng[5]).toBeCloseTo(77.592, 3);
  });
  it("one-way roads only go one way", () => {
    const net = tinyNet({ oneway: true });
    const w = new Float32Array(net.arcs).fill(60);
    const fwd = dijkstra(net, w, [{ node: 0, s: 0 }]);
    const back = dijkstra(net, w, [{ node: 5, s: 0 }]);
    expect(fwd[5]).toBe(300);
    expect(back[0]).toBe(Infinity);
    const rev = dijkstra(net, w, [{ node: 5, s: 0 }], { reverse: true });
    expect(rev[0]).toBe(300); // node 0 → node 5 takes 300 s
  });
  it("a cap drops paths whose own part runs past it", () => {
    const net = tinyNet();
    const w = new Float32Array(net.arcs).fill(60);
    const d = dijkstra(net, w, [{ node: 0, s: 1000 }], { cap: 130 });
    expect(d[2]).toBe(1120);
    expect(d[3]).toBe(Infinity);
  });
  it("finds the nearest junctions", () => {
    const net = tinyNet();
    const [hit] = nearestNodes(net, 12.9, 77.5185, 1);
    expect(hit.node).toBe(1);
    expect(nearestNodes(net, 13.2, 77.5, 1)).toEqual([]);
  });
});

describe("speeds", () => {
  it("a jammed corridor drops to its peak speed in its bad hours only", () => {
    const net = tinyNet({ corridor: true });
    const s = mergeSettings(tinyBase());
    expect(carKmph(net, s, 0, 9)).toBe(10);
    expect(carKmph(net, s, 0, 14)).toBeGreaterThan(25);
    const off = mergeSettings(tinyBase(), { roads: { trunk: { off: true } } });
    expect(carKmph(net, off, 0, 9)).toBeGreaterThan(15);
    const slower = mergeSettings(tinyBase(), { roads: { trunk: { peak: 6 } } });
    expect(carKmph(net, slower, 0, 9)).toBe(6);
  });
  it("the team's choke list replaces the defaults; switched-off ones drop out", () => {
    const base = tinyBase({ chokes: [{ id: "a", name: "A", lat: 12.9, lng: 77.5, delay: 5, hours: [[8, 11]] }] });
    expect(mergeSettings(base).chokes).toHaveLength(1);
    expect(mergeSettings(base, { chokes: [] }).chokes).toHaveLength(0);
    expect(mergeSettings(base, { chokes: [{ id: "b", name: "B", lat: 12.9, lng: 77.55, delay: 3, hours: [], off: true }] }).chokes).toHaveLength(0);
  });
  it("a choke point's wait is paid once, entering it, in its hours", () => {
    const net = tinyNet();
    const base = tinyBase({ chokes: [{ id: "mid", name: "Mid", lat: 12.9, lng: 77.5 + 2 * 0.0184, delay: 10, hours: [[8, 11]] }] });
    const ctx = makeCity(net, base, {}, { gridStep: 0.01 });
    const map = chokeNodes(net, ctx.settings.chokes);
    expect(map[2]).toBe(0);
    expect(map[0]).toBe(-1);
    const peak = personCells(ctx, { lat: 12.9, lng: 77.5, mode: "car", reachBy: 9.75, leaveAt: 9 }, "");
    const calm = personCells(ctx, { lat: 12.9, lng: 77.5, mode: "car", reachBy: 15, leaveAt: 14 }, "");
    const at = (r) => minutesAt(ctx, [r], 12.9, 77.592)[0];
    expect(at(peak).pm - at(calm).pm).toBeGreaterThan(10); // the wait and the slower peak road
  });
  it("a bike beats a car in a jam", () => {
    const net = tinyNet({ corridor: true });
    const ctx = makeCity(net, tinyBase(), {}, { gridStep: 0.01 });
    const p = { lat: 12.9, lng: 77.5, reachBy: 9.75, leaveAt: 18.5 };
    const car = minutesAt(ctx, [personCells(ctx, { ...p, mode: "car" })], 12.9, 77.592)[0].worst;
    const bike = minutesAt(ctx, [personCells(ctx, { ...p, mode: "bike" })], 12.9, 77.592)[0].worst;
    expect(bike).toBeLessThan(car);
  });
  it("a shuttle takes longer than driving yourself", () => {
    const ctx = makeCity(tinyNet(), tinyBase(), {}, { gridStep: 0.01 });
    const p = { lat: 12.9, lng: 77.5, reachBy: 9.75, leaveAt: 18.5 };
    const car = minutesAt(ctx, [personCells(ctx, { ...p, mode: "car" })], 12.9, 77.592)[0].worst;
    const bus = minutesAt(ctx, [personCells(ctx, { ...p, mode: "shuttle" })], 12.9, 77.592)[0].worst;
    expect(bus - car).toBeGreaterThan(10);
  });
  it("jam timer colours: a corridor is redder in its bad hours", () => {
    const road = { peak: 10, hours: [[8, 11]] };
    expect(corridorLoad(road, 9)).toBeLessThan(corridorLoad(road, 14));
    expect(corridorLoad({ ...road, off: true }, 9)).toBeGreaterThan(corridorLoad(road, 9));
  });
});

describe("metro", () => {
  const lines = [
    { key: "a", status: "open", opens: "", stations: [["A1", 12.9, 77.5], ["A2", 12.9, 77.55], ["X", 12.9, 77.6]] },
    { key: "b", status: "upcoming", opens: "2027-06", stations: [["X", 12.9, 77.6], ["B2", 12.95, 77.6]] },
  ];
  it("opens lines by their date", () => {
    expect(metroGraph(lines, "").stations).toHaveLength(3);
    expect(metroGraph(lines, "2027-05").stations).toHaveLength(3);
    const g = metroGraph(lines, "2027-06");
    expect(g.stations).toHaveLength(5);
    // the interchange at X links the lines
    const x = g.stations.findIndex((s) => s.name === "X" && s.line === "a");
    expect(g.adj[x].some(([v]) => g.stations[v].line === "b")).toBe(true);
  });
});

describe("ranking", () => {
  it("lists every two-group split once", () => {
    expect(twoGroupSplits(2)).toHaveLength(1);
    expect(twoGroupSplits(3)).toHaveLength(3);
    expect(twoGroupSplits(4)).toHaveLength(7);
  });
});

describe("Bengaluru, end to end", () => {
  const net = decodeNet(net0);
  const ctx = makeCity(net, base0, {});
  const office = (name) => base0.offices.find((o) => o.name === name);
  const area = (lat, lng) => ({ lat, lng });
  const HSR = area(12.9116, 77.6389);
  const HEBBAL = area(13.04, 77.597);
  const BELLANDUR = area(12.93, 77.678);

  it("covers the city", () => {
    expect(net.nNodes).toBeGreaterThan(8000);
    expect(cellAt(ctx.grid, HSR.lat, HSR.lng)).toBeGreaterThan(-1);
    expect(base0.metro.filter((l) => l.status === "open").length).toBeGreaterThanOrEqual(4);
    expect(base0.chokes.length).toBeGreaterThan(25);
  });
  it("peak-hour times look like Bangalore", () => {
    const manyata = personCells(ctx, { ...office("Manyata Tech Park"), mode: "car", reachBy: 9.5, leaveAt: 18.5 });
    const [hsr] = minutesAt(ctx, [manyata], HSR.lat, HSR.lng);
    const [hebbal] = minutesAt(ctx, [manyata], HEBBAL.lat, HEBBAL.lng);
    expect(hsr.worst).toBeGreaterThan(55);
    expect(hsr.worst).toBeLessThan(120);
    expect(hebbal.worst).toBeLessThan(hsr.worst / 1.6);
    const etv = personCells(ctx, { ...office("Embassy Tech Village"), mode: "car", reachBy: 9.5, leaveAt: 18.5 });
    expect(minutesAt(ctx, [etv], BELLANDUR.lat, BELLANDUR.lng)[0].worst).toBeLessThan(30);
  });
  it("an upcoming metro line makes Manyata reachable by metro", () => {
    const p = { ...office("Manyata Tech Park"), mode: "metro", reachBy: 9.5, leaveAt: 18.5 };
    const today = minutesAt(ctx, [personCells(ctx, p, "")], HEBBAL.lat, HEBBAL.lng)[0].worst;
    const later = minutesAt(ctx, [personCells(ctx, p, "2028-06")], HEBBAL.lat, HEBBAL.lng)[0].worst;
    expect(later).toBeLessThan(today);
  });
  it("ranks areas for a couple, and suggests two flats for far-apart flatmates", () => {
    const areas = [
      { key: "hsr", label: "HSR Layout", ...HSR },
      { key: "hebbal", label: "Hebbal", ...HEBBAL },
      { key: "bellandur", label: "Bellandur", ...BELLANDUR },
      { key: "ecity", label: "Electronic City", lat: 12.8452, lng: 77.6602 },
      { key: "yelahanka", label: "Yelahanka", lat: 13.1007, lng: 77.5963 },
    ];
    const people = [
      { ...office("Embassy Tech Village"), mode: "car", reachBy: 9.5, leaveAt: 18.5, limit: 40 },
      { ...office("Prestige Tech Park"), mode: "bike", reachBy: 10, leaveAt: 19, limit: 40 },
    ];
    const cells = people.map((p) => personCells(ctx, p));
    const ranked = rankAreas(ctx, areas, people, cells);
    expect(ranked[0].key).toBe("bellandur");
    expect(ranked[0].mins).toHaveLength(2);
    const far = [
      { ...office("Electronic City Phase 1"), mode: "car", reachBy: 9.5, leaveAt: 18.5, limit: 35 },
      { ...office("Airport (KIA)"), mode: "car", reachBy: 9.5, leaveAt: 18.5, limit: 35 },
    ];
    const farCells = far.map((p) => personCells(ctx, p));
    const together = rankAreas(ctx, areas, far, farCells);
    const split = bestSplit(ctx, areas, far, farCells, together);
    expect(split).not.toBeNull();
    expect(split.groups.map((g) => g.area.key).sort()).toEqual(["ecity", "yelahanka"]);
  });
});

describe("plan", () => {
  it("the brokerage budget is R − R/N", () => {
    expect(brokerageBudget(40000, 11)).toBe(36364);
    expect(brokerageBudget(40000, 22)).toBe(38182);
    expect(brokerageBudget(40000, 2 * 12)).toBe(38333); // the calculator's default: 2 years
    expect(brokerageBudget(40000, 0)).toBe(0);
    expect(brokerageBudget("", 11)).toBe(0);
  });
  it("a shared plan round-trips through the link", () => {
    const people = [
      newPerson("Me", { office: { label: "Manyata Tech Park", lat: 13.04829, lng: 77.6211 }, mode: "metro", reachBy: 10, leaveAt: 19, limit: 50 }),
      newPerson("Wife", { office: null }),
    ];
    const back = decodePlan(`#${encodePlan({ group: "family", people })}`);
    expect(back.group).toBe("family");
    expect(back.people).toHaveLength(1);
    expect(back.people[0]).toMatchObject({ label: "Me", mode: "metro", reachBy: 10, leaveAt: 19, limit: 50 });
    expect(back.people[0].office).toEqual({ label: "Manyata Tech Park", lat: 13.04829, lng: 77.6211 });
    expect(decodePlan("#p=garbage")).toBeNull();
    expect(decodePlan("")).toBeNull();
  });
  it("labels and links", () => {
    expect(minutesLabel(45.4)).toBe("45 min");
    expect(minutesLabel(80)).toBe("1 h 20 min");
    expect(minutesLabel(Infinity)).toBe("—");
    expect(googleMapsLink({ lat: 1, lng: 2 }, { lat: 3, lng: 4 }, "metro")).toContain("travelmode=transit");
    const s = planSummary({ areas: ["HSR Layout"], bhk: "2 BHK", budget: 40000, people: [newPerson("Me", { office: { label: "ETV", lat: 1, lng: 2 } })] });
    expect(s).toContain("Areas: HSR Layout");
    expect(s).toContain("Me: ETV by Car / cab");
  });
  it("finds an area's CRM standard rent the way deals do", () => {
    const rents = [{ area: "hsr", r2: 59000 }, { area: "hsr layout sector 2", r2: 62000 }, { area: "btm", r2: 38000 }];
    expect(rentFor(rents, "HSR Layout").r2).toBe(59000);
    expect(rentFor(rents, "Whitefield")).toBeNull();
    expect(inrShort(38000)).toBe("₹38k");
    expect(inrShort(120000)).toBe("₹1.2L");
  });
});
