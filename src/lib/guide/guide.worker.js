/**
 * The rental guide's commute engine, off the main thread: the road network
 * loads and the city is prepared here, so the page stays smooth on a phone.
 *
 * in:  { type: "init", city, base, overrides, areas }
 *      { type: "compute", id, people: [{ lat, lng, mode, reachBy, leaveAt, limit }], when, split }
 * out: { type: "ready", grid } | { type: "result", id, cells: [{ worst, am, pm }], ranked, minsByKey, split } | { type: "error", id, message }
 */
import { decodeNet, makeCity, personCells, rankAreas, bestSplit, minutesAt } from "./engine";

const NETS = {
  Bengaluru: () => import("../../data/guide/bengaluru-net.json").then((m) => m.default),
};

let ctx = null;
let areas = [];
let readyP = null;

const plainArea = (a) => ({ key: a.key, label: a.label, lat: a.lat, lng: a.lng, strain: a.strain, total: a.total, mins: a.mins });

self.onmessage = async (e) => {
  const msg = e.data || {};
  try {
    if (msg.type === "init") {
      areas = msg.areas || [];
      readyP = (async () => {
        const raw = await (NETS[msg.city] || NETS.Bengaluru)();
        ctx = makeCity(decodeNet(raw), msg.base, msg.overrides);
        const { s, w, n, e: east, rows, cols, step } = ctx.grid;
        self.postMessage({ type: "ready", grid: { s, w, n, e: east, rows, cols, step } });
      })();
      await readyP;
      return;
    }
    if (msg.type === "compute") {
      if (!readyP) throw new Error("Not started.");
      await readyP;
      const cells = msg.people.map((p) => personCells(ctx, p, msg.when || ""));
      const ranked = rankAreas(ctx, areas, msg.people, cells);
      const split = msg.split ? bestSplit(ctx, areas, msg.people, cells, ranked) : null;
      // Every area's minutes per person (the page ranks them by everything else that matters).
      const minsByKey = Object.fromEntries(areas.map((a) => [a.key, minutesAt(ctx, cells, a.lat, a.lng)]));
      const transfer = cells.flatMap((c) => [c.worst.buffer, c.am.buffer, c.pm.buffer]);
      self.postMessage({
        type: "result",
        id: msg.id,
        cells,
        ranked: ranked.slice(0, 12).map(plainArea),
        minsByKey,
        split: split && { strain: split.strain, groups: split.groups.map((g) => ({ people: g.people, area: plainArea(g.area) })) },
      }, transfer);
    }
  } catch (err) {
    self.postMessage({ type: "error", id: msg.id, message: err?.message || "Something went wrong." });
  }
};
