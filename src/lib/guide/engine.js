/**
 * The rental guide's commute engine — peak-hour travel times across a city,
 * worked out on the visitor's phone, no routing service per search.
 *
 * The road network is OpenStreetMap's (src/data/guide/<city>-net.json, built
 * once from the main roads: motorway → tertiary). Every road has a free-flow
 * speed by its class; a city-wide weekday curve slows it hour by hour; the
 * jammed corridors (ORR, Hosur Road, Sarjapur Road…) drop to their own peak
 * speed in their bad hours; and the choke points (Silk Board, KR Puram,
 * Hebbal…) add their typical wait when a route passes through them. All of
 * those are the team's to tune (CRM → Rental guide): the numbers here are
 * estimates from public traffic reports, not anybody's live traffic.
 *
 * A search is a few Dijkstra runs over ~11,500 junctions from each office:
 * the morning trip (home → office, arriving by the reach-by time) runs on the
 * reversed graph, the evening one (office → home, leaving at the leave-at
 * time) forwards. The slower of the two is the person's commute. Then every
 * cell of a ~550 m grid over the city reads its nearest junction, so the map
 * can colour the whole city at once.
 *
 * Metro: walk (≤1.2 km) or an auto to a station, wait, ride (interchanges
 * cost a transfer), then walk or an auto to the office — each auto leg capped
 * so "metro" never quietly means "auto all the way".
 *
 * Pure functions, no React, no network: lib/guide/engine.test.js.
 */

/** Free-flow car speed (km/h) by road class: motorway, trunk, primary, secondary, tertiary. */
export const CLASS_KMPH = [62, 46, 36, 29, 24];
/** Slip roads run slower than their road. */
const LINK_FACTOR = 0.7;
/**
 * A weekday's speed, as a share of free flow, hour by hour (0–23). Shaped on
 * Bengaluru's published rush-hour figures (TomTom 2025: ~14 km/h in the
 * evening rush, ~15 km/h in the morning; Bengaluru Traffic Police: ~18 km/h).
 */
export const HOUR_FACTOR = [1, 1, 1, 1, 1, 0.97, 0.9, 0.76, 0.58, 0.5, 0.53, 0.62, 0.66, 0.67, 0.66, 0.62, 0.56, 0.5, 0.46, 0.47, 0.55, 0.68, 0.82, 0.93];
/** Expressways (motorway class) feel the rush far less. */
const MOTORWAY_DAMPING = 0.45;

export const MODES = ["car", "bike", "metro", "shuttle"];
const WALK_KMPH = 4.5;
const LOCAL_KMPH = 14; // the lane from a home or office to the nearest main road
const ROUTE_FACTOR = 1.3; // a lane is never a straight line
const SNAP_MAX_M = 1500; // further than this from a main road: no answer for that spot
const MORNING_LEAD_H = 0.75; // the morning trip is costed from ~45 min before the reach-by time

// Metro
const METRO_KMPH = 33; // average between stations, stops included
const METRO_DWELL_S = 30;
const METRO_WAIT_S = 4 * 60; // half a peak headway + platform
const METRO_TRANSFER_S = 5 * 60;
const METRO_WALK_MAX_M = 1200;
const AUTO_WAIT_S = 3 * 60;
const AUTO_LEG_MAX_S = 25 * 60;

// Shuttle / bus: a car's time plus pick-ups along the way.
const SHUTTLE_FACTOR = 1.15;
const SHUTTLE_EXTRA_S = 10 * 60;

// Bike: filters through jams, slower on an open road.
const BIKE_JAM_GAIN = 1.35;
const BIKE_MIN_KMPH = 12;
const BIKE_MAX_KMPH = 40;
const BIKE_CHOKE_SHARE = 0.6;

const R = 6371000;
const rad = (d) => (d * Math.PI) / 180;
export function metres(lat1, lng1, lat2, lng2) {
  const a = Math.sin(rad(lat2 - lat1) / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lng2 - lng1) / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

/* ── Network ─────────────────────────────────────────────────────────────── */

/**
 * The packed network → typed arrays and both adjacency lists.
 * raw.n: node lat/lng ×1e5, delta-encoded; raw.e: [from, to, metres, flags]
 * per road, flags = class (0–4) | slip 8 | one-way 16 | (corridor index + 1) << 5.
 */
export function decodeNet(raw) {
  const nNodes = raw.n.length / 2;
  const lat = new Float64Array(nNodes);
  const lng = new Float64Array(nNodes);
  let a = 0;
  let b = 0;
  for (let i = 0; i < nNodes; i++) {
    a += raw.n[2 * i];
    b += raw.n[2 * i + 1];
    lat[i] = a / 1e5;
    lng[i] = b / 1e5;
  }
  const m = raw.e.length / 4;
  const from = new Int32Array(m);
  const to = new Int32Array(m);
  const len = new Float32Array(m);
  const cls = new Uint8Array(m);
  const link = new Uint8Array(m);
  const oneway = new Uint8Array(m);
  const corr = new Int16Array(m);
  let arcs = 0;
  for (let i = 0; i < m; i++) {
    from[i] = raw.e[4 * i];
    to[i] = raw.e[4 * i + 1];
    len[i] = raw.e[4 * i + 2];
    const f = raw.e[4 * i + 3];
    cls[i] = f & 7;
    link[i] = (f >> 3) & 1;
    oneway[i] = (f >> 4) & 1;
    corr[i] = (f >> 5) - 1;
    arcs += oneway[i] ? 1 : 2;
  }
  // Arcs: every road one way, two-way roads both ways. arcEdge → the road.
  const arcFrom = new Int32Array(arcs);
  const arcTo = new Int32Array(arcs);
  const arcEdge = new Int32Array(arcs);
  let k = 0;
  for (let i = 0; i < m; i++) {
    arcFrom[k] = from[i]; arcTo[k] = to[i]; arcEdge[k] = i; k++;
    if (!oneway[i]) { arcFrom[k] = to[i]; arcTo[k] = from[i]; arcEdge[k] = i; k++; }
  }
  const csr = (key) => {
    const start = new Int32Array(nNodes + 1);
    for (let i = 0; i < arcs; i++) start[key[i] + 1]++;
    for (let i = 0; i < nNodes; i++) start[i + 1] += start[i];
    const fill = start.slice(0, nNodes);
    const list = new Int32Array(arcs);
    for (let i = 0; i < arcs; i++) list[fill[key[i]]++] = i;
    return { start, list };
  };
  const net = { nNodes, lat, lng, m, from, to, len, cls, link, oneway, corr, arcs, arcFrom, arcTo, arcEdge, out: csr(arcFrom), inn: csr(arcTo) };
  net.index = buildIndex(net);
  return net;
}

const CELL_DEG = 0.01;
function buildIndex(net) {
  const buckets = new Map();
  for (let i = 0; i < net.nNodes; i++) {
    const key = `${Math.floor(net.lat[i] / CELL_DEG)}:${Math.floor(net.lng[i] / CELL_DEG)}`;
    let b = buckets.get(key);
    if (!b) buckets.set(key, (b = []));
    b.push(i);
  }
  return buckets;
}

/** The k nearest junctions within maxM: [{ node, m }], nearest first. */
export function nearestNodes(net, lat, lng, k = 3, maxM = SNAP_MAX_M) {
  const r = Math.ceil(maxM / 1000 / 1.1) + 1;
  const bi = Math.floor(lat / CELL_DEG);
  const bj = Math.floor(lng / CELL_DEG);
  const hits = [];
  for (let di = -r; di <= r; di++) {
    for (let dj = -r; dj <= r; dj++) {
      const b = net.index.get(`${bi + di}:${bj + dj}`);
      if (!b) continue;
      for (const n of b) {
        const d = metres(lat, lng, net.lat[n], net.lng[n]);
        if (d <= maxM) hits.push({ node: n, m: d });
      }
    }
  }
  hits.sort((x, y) => x.m - y.m);
  return hits.slice(0, k);
}

/* ── Speeds and the city's settings ──────────────────────────────────────── */

/** "8:30" → 8.5; numbers pass through. */
export function hourOf(t) {
  if (typeof t === "number") return t;
  const m = /^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/i.exec(String(t || "").trim());
  if (!m) return NaN;
  let h = Number(m[1]) + (m[2] ? Number(m[2]) / 60 : 0);
  if (m[3]) {
    const pm = m[3].toLowerCase() === "pm";
    if (pm && h < 12) h += 12;
    if (!pm && h >= 12) h -= 12;
  }
  return h;
}

/** The city curve at a (fractional) hour. */
export function hourFactor(h) {
  const x = ((h % 24) + 24) % 24;
  const i = Math.floor(x);
  const t = x - i;
  return HOUR_FACTOR[i] * (1 - t) + HOUR_FACTOR[(i + 1) % 24] * t;
}

/**
 * How bad a road's or junction's hours are at h: 1 inside a bad window, ramping
 * 0→1 over the hour before it starts and 1→0 over the hour after it ends.
 */
export function badness(hours, h) {
  let best = 0;
  for (const [a, b] of hours || []) {
    if (h >= a && h <= b) return 1;
    if (h >= a - 1 && h < a) best = Math.max(best, h - (a - 1));
    if (h > b && h <= b + 1) best = Math.max(best, b + 1 - h);
  }
  return best;
}

/**
 * The settings in force: the city's defaults (its base file) with the team's
 * changes from the CRM laid over them.
 *   overrides.roads  { key: { peak?, hours?, off? } }
 *   overrides.chokes [{ id, name, lat, lng, delay, hours, off? }] — replaces the list when given
 *   overrides.metro  { key: { opens?, status? } }
 */
export function mergeSettings(base, overrides = {}) {
  const o = overrides || {};
  const roads = (base.corridors || []).map((c) => ({ ...c, ...(o.roads?.[c.key] || {}) }));
  const chokes = (Array.isArray(o.chokes) ? o.chokes : base.chokes || []).filter((c) => !c.off && Number.isFinite(c.lat) && Number.isFinite(c.lng));
  const metro = (base.metro || []).map((l) => ({ ...l, ...(o.metro?.[l.key] || {}) }));
  return { roads, chokes, metro };
}

/** Car speed (km/h) on road i at hour h. */
export function carKmph(net, settings, i, h) {
  const c = net.cls[i];
  let v = CLASS_KMPH[c] * (net.link[i] ? LINK_FACTOR : 1);
  const hf = hourFactor(h);
  v *= c === 0 ? 1 - (1 - hf) * MOTORWAY_DAMPING : hf;
  const k = net.corr[i];
  const road = k >= 0 ? settings.roads[k] : null;
  if (road && !road.off && Number(road.peak) > 0) {
    const w = badness(road.hours, h);
    if (w > 0) v = Math.min(v, v * (1 - w) + Number(road.peak) * w);
  }
  return Math.max(4, v);
}

const CHOKE_RADIUS_M = 400;

/** Which junctions each choke point covers: Int16Array node → choke index (or -1). */
export function chokeNodes(net, chokes) {
  const map = new Int16Array(net.nNodes).fill(-1);
  chokes.forEach((c, ci) => {
    const near = nearestNodes(net, c.lat, c.lng, 400, CHOKE_RADIUS_M);
    const nodes = near.length ? near : nearestNodes(net, c.lat, c.lng, 1, 1500);
    for (const { node } of nodes) if (map[node] < 0) map[node] = ci;
  });
  return map;
}

/**
 * Seconds per arc for a mode at an hour. A choke's wait is paid once, on the
 * arc that enters its zone from outside.
 */
export function arcSeconds(ctx, mode, h) {
  const key = `${mode}@${Math.round(h * 4) / 4}`;
  const hit = ctx.weights.get(key);
  if (hit) return hit;
  const { net, settings, chokeOf } = ctx;
  const hq = Math.round(h * 4) / 4;
  const edgeS = new Float32Array(net.m);
  for (let i = 0; i < net.m; i++) {
    let v = carKmph(net, settings, i, hq);
    if (mode === "bike") v = Math.min(BIKE_MAX_KMPH, Math.max(BIKE_MIN_KMPH, v * BIKE_JAM_GAIN));
    edgeS[i] = (net.len[i] / 1000 / v) * 3600;
  }
  const chokeS = settings.chokes.map((c) => Number(c.delay || 0) * 60 * badness(c.hours, hq) * (mode === "bike" ? BIKE_CHOKE_SHARE : 1));
  const w = new Float32Array(net.arcs);
  for (let a = 0; a < net.arcs; a++) {
    let s = edgeS[net.arcEdge[a]];
    const ci = chokeOf[net.arcTo[a]];
    if (ci >= 0 && chokeOf[net.arcFrom[a]] !== ci) s += chokeS[ci];
    if (mode === "shuttle") s *= SHUTTLE_FACTOR;
    w[a] = s;
  }
  if (ctx.weights.size > 24) ctx.weights.clear();
  ctx.weights.set(key, w);
  return w;
}

/* ── Shortest paths ──────────────────────────────────────────────────────── */

/** A binary min-heap of (cost, node) on typed arrays. */
class Heap {
  constructor(cap) { this.c = new Float64Array(cap); this.n = new Int32Array(cap); this.size = 0; }
  push(cost, node) {
    if (this.size >= this.c.length) {
      const c = new Float64Array(this.c.length * 2); c.set(this.c); this.c = c;
      const n = new Int32Array(this.n.length * 2); n.set(this.n); this.n = n;
    }
    let i = this.size++;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.c[p] <= cost) break;
      this.c[i] = this.c[p]; this.n[i] = this.n[p]; i = p;
    }
    this.c[i] = cost; this.n[i] = node;
  }
  pop() {
    const cost = this.c[0];
    const node = this.n[0];
    const lc = this.c[--this.size];
    const ln = this.n[this.size];
    let i = 0;
    for (;;) {
      let k = 2 * i + 1;
      if (k >= this.size) break;
      if (k + 1 < this.size && this.c[k + 1] < this.c[k]) k++;
      if (this.c[k] >= lc) break;
      this.c[i] = this.c[k]; this.n[i] = this.n[k]; i = k;
    }
    this.c[i] = lc; this.n[i] = ln;
    return [cost, node];
  }
}

/**
 * Seconds from the sources to every junction (forward), or from every
 * junction to the sources (reverse). sources: [{ node, s }]. `cap`, when
 * given, drops paths whose own driving part (not the seeded cost) passes it.
 */
export function dijkstra(net, w, sources, { reverse = false, cap = Infinity } = {}) {
  const dist = new Float64Array(net.nNodes).fill(Infinity);
  const leg = cap < Infinity ? new Float64Array(net.nNodes).fill(Infinity) : null;
  const heap = new Heap(4096);
  for (const { node, s } of sources) {
    if (s < dist[node]) { dist[node] = s; if (leg) leg[node] = 0; heap.push(s, node); }
  }
  const adj = reverse ? net.inn : net.out;
  const other = reverse ? net.arcFrom : net.arcTo;
  while (heap.size) {
    const [d, u] = heap.pop();
    if (d > dist[u]) continue;
    for (let p = adj.start[u]; p < adj.start[u + 1]; p++) {
      const a = adj.list[p];
      const v = other[a];
      const nd = d + w[a];
      if (nd < dist[v]) {
        if (leg) {
          const nl = leg[u] + w[a];
          if (nl > cap) continue;
          leg[v] = nl;
        }
        dist[v] = nd;
        heap.push(nd, v);
      }
    }
  }
  return dist;
}

/* ── The city ────────────────────────────────────────────────────────────── */

/**
 * Everything a search needs, built once per city (and again when the team's
 * settings change): the network, the settings, which junctions sit in a choke
 * point, the map grid and each grid cell's nearest junction.
 */
export function makeCity(net, base, overrides, { gridStep = 0.005 } = {}) {
  const settings = mergeSettings(base, overrides);
  const ctx = { net, base, settings, chokeOf: chokeNodes(net, settings.chokes), weights: new Map() };
  let s = Infinity, w = Infinity, n = -Infinity, e = -Infinity;
  for (let i = 0; i < net.nNodes; i++) {
    s = Math.min(s, net.lat[i]); n = Math.max(n, net.lat[i]);
    w = Math.min(w, net.lng[i]); e = Math.max(e, net.lng[i]);
  }
  // A margin round the roads, so homes just past the last junction still get a cell.
  const pad = gridStep * 2;
  s -= pad; w -= pad; n += pad; e += pad;
  const rows = Math.ceil((n - s) / gridStep);
  const cols = Math.ceil((e - w) / gridStep);
  const cellNode = new Int32Array(rows * cols).fill(-1);
  const cellM = new Float32Array(rows * cols);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const [hit] = nearestNodes(net, s + (r + 0.5) * gridStep, w + (c + 0.5) * gridStep, 1, SNAP_MAX_M);
      if (hit) { cellNode[r * cols + c] = hit.node; cellM[r * cols + c] = hit.m; }
    }
  }
  ctx.grid = { s, w, n: s + rows * gridStep, e: w + cols * gridStep, step: gridStep, rows, cols, cellNode, cellM };
  return ctx;
}

/** The grid cell holding a spot (or -1 off the grid). */
export function cellAt(grid, lat, lng) {
  const r = Math.floor((lat - grid.s) / grid.step);
  const c = Math.floor((lng - grid.w) / grid.step);
  if (r < 0 || c < 0 || r >= grid.rows || c >= grid.cols) return -1;
  return r * grid.cols + c;
}

const accessS = (m, kmph) => ((m * ROUTE_FACTOR) / 1000 / kmph) * 3600;

/** A spot onto the network: [{ node, s }] with the lane time to each of the nearest junctions. */
function seedsAt(ctx, lat, lng, extraS = 0) {
  return nearestNodes(ctx.net, lat, lng, 3).map(({ node, m }) => ({ node, s: extraS + accessS(m, LOCAL_KMPH) }));
}

/** Per-cell seconds from a per-junction array (+ the cell's lane to its junction). */
function toCells(ctx, dist, kmph = LOCAL_KMPH) {
  const { cellNode, cellM } = ctx.grid;
  const out = new Float32Array(cellNode.length).fill(Infinity);
  for (let i = 0; i < cellNode.length; i++) {
    const n = cellNode[i];
    if (n >= 0 && dist[n] < Infinity) out[i] = dist[n] + accessS(cellM[i], kmph);
  }
  return out;
}

/** The metro network open at a date ("2027-06"): stations, line legs and interchanges. */
export function metroGraph(lines, when = "") {
  const open = lines.filter((l) => l.status === "open" || (when && l.opens && l.opens <= when));
  const st = [];
  const edges = [];
  for (const l of open) {
    let prev = -1;
    for (const [name, lat, lng] of l.stations) {
      const id = st.length;
      st.push({ id, name, lat, lng, line: l.key });
      if (prev >= 0) {
        const d = metres(st[prev].lat, st[prev].lng, lat, lng);
        const s = ((d * 1.12) / 1000 / METRO_KMPH) * 3600 + METRO_DWELL_S;
        edges.push([prev, id, s]);
      }
      prev = id;
    }
  }
  // Interchanges: the same station on two lines (or two lines' stations a short walk apart).
  for (let i = 0; i < st.length; i++) {
    for (let j = i + 1; j < st.length; j++) {
      if (st[i].line === st[j].line) continue;
      if (metres(st[i].lat, st[i].lng, st[j].lat, st[j].lng) < 350) edges.push([i, j, METRO_TRANSFER_S]);
    }
  }
  const adj = st.map(() => []);
  for (const [a, b, s] of edges) { adj[a].push([b, s]); adj[b].push([a, s]); }
  return { stations: st, adj };
}

function stationDijkstra(g, seed) {
  const dist = seed.slice();
  const done = new Uint8Array(dist.length);
  for (;;) {
    let u = -1;
    for (let i = 0; i < dist.length; i++) if (!done[i] && dist[i] < Infinity && (u < 0 || dist[i] < dist[u])) u = i;
    if (u < 0) break;
    done[u] = 1;
    for (const [v, s] of g.adj[u]) if (dist[u] + s < dist[v]) dist[v] = dist[u] + s;
  }
  return dist;
}

/**
 * One trip for every cell, in seconds.
 * dir "to": home → office, costed at hour h (morning). dir "from": office → home (evening).
 */
export function tripCells(ctx, { lat, lng }, mode, h, dir, metroWhen = "") {
  const reverse = dir === "to";
  if (mode !== "metro") {
    const w = arcSeconds(ctx, mode === "shuttle" ? "shuttle" : mode, h);
    const dist = dijkstra(ctx.net, w, seedsAt(ctx, lat, lng), { reverse });
    const cells = toCells(ctx, dist);
    if (mode === "shuttle") for (let i = 0; i < cells.length; i++) cells[i] += SHUTTLE_EXTRA_S;
    return cells;
  }
  const g = metroGraph(ctx.settings.metro, metroWhen);
  if (!g.stations.length) return new Float32Array(ctx.grid.cellNode.length).fill(Infinity);
  const auto = arcSeconds(ctx, "car", h);
  // Office side: walk, or an auto (capped), between the office and each station.
  const officeRoad = dijkstra(ctx.net, auto, seedsAt(ctx, lat, lng), { reverse, cap: AUTO_LEG_MAX_S });
  const officeLeg = g.stations.map((s) => {
    const m = metres(s.lat, s.lng, lat, lng);
    const walk = m <= METRO_WALK_MAX_M ? accessS(m, WALK_KMPH) : Infinity;
    const [snap] = nearestNodes(ctx.net, s.lat, s.lng, 1);
    const byAuto = snap && officeRoad[snap.node] < Infinity ? officeRoad[snap.node] + accessS(snap.m, LOCAL_KMPH) + AUTO_WAIT_S : Infinity;
    return Math.min(walk, byAuto);
  });
  // Ride: from every station to the office (or the office to every station).
  const viaMetro = stationDijkstra(g, officeLeg).map((s) => s + METRO_WAIT_S);
  // Home side: an auto (capped) from each cell's junction to a station…
  const seeds = [];
  g.stations.forEach((s, i) => {
    if (viaMetro[i] === Infinity) return;
    for (const { node, m } of nearestNodes(ctx.net, s.lat, s.lng, 2)) seeds.push({ node, s: viaMetro[i] + AUTO_WAIT_S + accessS(m, LOCAL_KMPH) });
  });
  const homeRoad = dijkstra(ctx.net, auto, seeds, { reverse, cap: AUTO_LEG_MAX_S });
  const cells = toCells(ctx, homeRoad);
  // …or a walk, for cells near a station.
  const { rows, cols, s: s0, w: w0, step } = ctx.grid;
  const reach = Math.ceil(METRO_WALK_MAX_M / 1000 / 0.5 / (step * 111)) + 1;
  g.stations.forEach((st, i) => {
    if (viaMetro[i] === Infinity) return;
    const r0 = Math.floor((st.lat - s0) / step);
    const c0 = Math.floor((st.lng - w0) / step);
    for (let r = r0 - reach; r <= r0 + reach; r++) {
      for (let c = c0 - reach; c <= c0 + reach; c++) {
        if (r < 0 || c < 0 || r >= rows || c >= cols) continue;
        const m = metres(s0 + (r + 0.5) * step, w0 + (c + 0.5) * step, st.lat, st.lng);
        if (m > METRO_WALK_MAX_M) continue;
        const t = viaMetro[i] + accessS(m, WALK_KMPH);
        if (t < cells[r * cols + c]) cells[r * cols + c] = t;
      }
    }
  });
  return cells;
}

/**
 * One person's commute for every cell, in minutes: the slower of the morning
 * (reach by `reachBy`) and the evening (leave at `leaveAt`) trip.
 * person: { lat, lng, mode, reachBy, leaveAt }.
 */
export function personCells(ctx, person, metroWhen = "") {
  const am = tripCells(ctx, person, person.mode || "car", hourOf(person.reachBy ?? 9.5) - MORNING_LEAD_H, "to", metroWhen);
  const pm = tripCells(ctx, person, person.mode || "car", hourOf(person.leaveAt ?? 18.5), "from", metroWhen);
  const worst = new Float32Array(am.length);
  for (let i = 0; i < am.length; i++) worst[i] = Math.max(am[i], pm[i]) / 60;
  for (let i = 0; i < am.length; i++) { am[i] /= 60; pm[i] /= 60; }
  return { worst, am, pm };
}

/* ── Reading the results ─────────────────────────────────────────────────── */

/** A cell's minutes, or the nearest answered cell's within two rings. */
function readCell(grid, arr, i) {
  if (i < 0) return Infinity;
  if (arr[i] < Infinity) return arr[i];
  const r0 = Math.floor(i / grid.cols);
  const c0 = i % grid.cols;
  let best = Infinity;
  for (let ring = 1; ring <= 2 && best === Infinity; ring++) {
    for (let r = r0 - ring; r <= r0 + ring; r++) {
      for (let c = c0 - ring; c <= c0 + ring; c++) {
        if (r < 0 || c < 0 || r >= grid.rows || c >= grid.cols) continue;
        best = Math.min(best, arr[r * grid.cols + c]);
      }
    }
  }
  return best;
}

/** Minutes at a spot for each person's result ({ worst, am, pm }). */
export function minutesAt(ctx, results, lat, lng) {
  const i = cellAt(ctx.grid, lat, lng);
  return results.map((r) => ({ worst: readCell(ctx.grid, r.worst, i), am: readCell(ctx.grid, r.am, i), pm: readCell(ctx.grid, r.pm, i) }));
}

/** How far over their limit a spot is for the worst-off person (1 = exactly at it). */
export function strain(mins, people) {
  let s = 0;
  mins.forEach((m, k) => { s = Math.max(s, m.worst / Math.max(5, Number(people[k].limit) || 45)); });
  return s;
}

/**
 * The areas ranked for a group: each area's minutes per person and its
 * strain (the worst-off person's share of their limit); lowest strain first,
 * then the shortest total.
 */
export function rankAreas(ctx, areas, people, results) {
  return areas
    .map((a) => {
      const mins = minutesAt(ctx, results, a.lat, a.lng);
      const total = mins.reduce((t, m) => t + m.worst, 0);
      return { ...a, mins, strain: strain(mins, people), total };
    })
    .filter((a) => Number.isFinite(a.strain))
    .sort((x, y) => x.strain - y.strain || x.total - y.total);
}

/** Every way to split people 0..n-1 into two non-empty groups (each split once). */
export function twoGroupSplits(n) {
  const out = [];
  for (let mask = 1; mask < (1 << n) - 1; mask++) {
    if (mask & 1) out.push([[...Array(n).keys()].filter((i) => mask & (1 << i)), [...Array(n).keys()].filter((i) => !(mask & (1 << i)))]);
  }
  return out;
}

/**
 * Flatmates who can't all fit in one area: the best way to split into two
 * flats, when that gets everyone within their limit (or much closer).
 * → null, or { groups: [{ people: [i…], area }, { … }], strain }.
 */
export function bestSplit(ctx, areas, people, results, together) {
  if (people.length < 2) return null;
  const now = together?.[0]?.strain ?? Infinity;
  if (now <= 1) return null;
  let best = null;
  for (const [ga, gb] of twoGroupSplits(people.length)) {
    const pick = (g) => rankAreas(ctx, areas, g.map((i) => people[i]), g.map((i) => results[i]))[0];
    const a = pick(ga);
    const b = pick(gb);
    if (!a || !b) continue;
    const s = Math.max(a.strain, b.strain);
    if (!best || s < best.strain) best = { strain: s, groups: [{ people: ga, area: a }, { people: gb, area: b }] };
  }
  if (!best || !(best.strain <= 1 || best.strain < now * 0.8)) return null;
  return best;
}

/* ── The jam timer ───────────────────────────────────────────────────────── */

/** A corridor's car speed at hour h relative to free flow (0–1), for colouring. */
export function corridorLoad(road, h) {
  const free = 36;
  const general = free * hourFactor(h);
  const w = road.off ? 0 : badness(road.hours, h);
  const v = w > 0 && Number(road.peak) > 0 ? Math.min(general, general * (1 - w) + Number(road.peak) * w) : general;
  return v / free;
}

/** Is a choke point jammed at h (0 = free, 1 = at its worst)? */
export const chokeLoad = (c, h) => (c.off ? 0 : badness(c.hours, h));
