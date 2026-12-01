/**
 * The visitor's plan in the rental guide: who is moving, where each of them
 * works, when, how they travel and how long a ride they'll put up with — and
 * the small sums the guide shows (the brokerage budget).
 *
 * A plan can be shared as a link: it rides in the URL's #fragment (never sent
 * to any server), so opening the link redraws the same map.
 */

export const GROUPS = [
  { id: "solo", label: "Just me" },
  { id: "family", label: "Couple or family" },
  { id: "flatmates", label: "Flatmates" },
];

export const MODE_LABELS = { car: "Car / cab", bike: "Bike", metro: "Metro", shuttle: "Shuttle / bus" };
export const MAX_FLATMATES = 4;
export const PERSON_COLORS = ["#0E7C68", "#7C3AED", "#D9480F", "#0369A1"];

/** Half-hour times from 6 am to 11:30 pm, as [hours, "9:30 am"]. */
export const TIMES = Array.from({ length: 36 }, (_, i) => {
  const h = 6 + i / 2;
  const hh = Math.floor(h);
  const mm = h % 1 ? "30" : "00";
  const label = `${hh % 12 || 12}:${mm} ${hh < 12 ? "am" : "pm"}`;
  return [h, label];
});
export const timeLabel = (h) => TIMES.find(([x]) => x === h)?.[1] || `${h}`;

let seq = 0;
const newId = () => `p${Date.now().toString(36)}${(seq++).toString(36)}`;

export function newPerson(label, extra = {}) {
  return { id: newId(), label, office: null, mode: "car", reachBy: 9.5, leaveAt: 18.5, limit: 45, ...extra };
}

/** The people a group starts with. */
export function peopleFor(group) {
  if (group === "family") return [newPerson("Husband"), newPerson("Wife")];
  if (group === "flatmates") return [newPerson("Me"), newPerson("Flatmate 2")];
  return [newPerson("Me")];
}

/** A kid's school trip (family only): earlier in, earlier out, a school bus or a drop. */
export const schoolTrip = () => newPerson("Kid's school", { reachBy: 8, leaveAt: 15, limit: 30, mode: "shuttle", school: true });

export const ready = (p) => Boolean(p.office && Number.isFinite(p.office.lat) && Number.isFinite(p.office.lng));

/* ── Sharing ─────────────────────────────────────────────────────────────── */

const b64 = (s) => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64 = (s) => decodeURIComponent(escape(atob(s.replace(/-/g, "+").replace(/_/g, "/"))));

/** A plan → the "#p=…" fragment. Only what redraws the map: no names beyond the labels typed. */
export function encodePlan({ group, people }) {
  const short = people.filter(ready).map((p) => [
    String(p.label || "").slice(0, 24), String(p.office.label || "").slice(0, 60),
    +p.office.lat.toFixed(5), +p.office.lng.toFixed(5), p.mode, p.reachBy, p.leaveAt, p.limit, p.school ? 1 : 0,
  ]);
  return `p=${b64(JSON.stringify({ v: 1, g: group, p: short }))}`;
}

/** "#p=…" → { group, people } or null when it isn't a plan. */
export function decodePlan(hash) {
  const m = /(?:^|[#&])p=([A-Za-z0-9_-]+)/.exec(hash || "");
  if (!m) return null;
  try {
    const d = JSON.parse(unb64(m[1]));
    if (d?.v !== 1 || !Array.isArray(d.p)) return null;
    const people = d.p.slice(0, MAX_FLATMATES + 1).map(([label, office, lat, lng, mode, reachBy, leaveAt, limit, school]) => {
      if (![lat, lng].every(Number.isFinite) || !MODE_LABELS[mode]) return null;
      return newPerson(String(label || "Me").slice(0, 24), {
        office: { label: String(office || "Office").slice(0, 60), lat, lng },
        mode,
        reachBy: Number.isFinite(reachBy) ? reachBy : 9.5,
        leaveAt: Number.isFinite(leaveAt) ? leaveAt : 18.5,
        limit: Math.min(180, Math.max(10, Number(limit) || 45)),
        school: Boolean(school),
      });
    }).filter(Boolean);
    if (!people.length) return null;
    return { group: GROUPS.some((g) => g.id === d.g) ? d.g : "solo", people };
  } catch {
    return null;
  }
}

/* ── Small sums ──────────────────────────────────────────────────────────── */

/**
 * The most rent worth paying for a flat with brokerage, when R is the most
 * you'd pay for one without: R − R / N over a stay of N months (brokerage
 * taken as about a month's rent, spread over the stay).
 */
export function brokerageBudget(maxRent, months) {
  const R = Number(maxRent);
  const N = Number(months);
  if (!(R > 0) || !(N >= 1)) return 0;
  return Math.max(0, Math.round(R - R / N));
}

export const inr = (n) => `₹${Math.round(Number(n) || 0).toLocaleString("en-IN")}`;

/** Google Maps directions for one trip (the live route, in Google's own app or site). */
export function googleMapsLink(from, to, mode) {
  const travelmode = mode === "metro" ? "transit" : "driving";
  const q = new URLSearchParams({ api: "1", origin: `${from.lat},${from.lng}`, destination: `${to.lat},${to.lng}`, travelmode });
  return `https://www.google.com/maps/dir/?${q.toString()}`;
}

/** What the team reads in the CRM when someone taps "Send me flats". */
export function planSummary({ areas, bhk, budget, people }) {
  const who = people.filter(ready).map((p) => `${p.label}: ${p.office.label} by ${MODE_LABELS[p.mode]}, in ${timeLabel(p.reachBy)} / out ${timeLabel(p.leaveAt)}, max ${p.limit} min`);
  return [
    areas.length ? `Areas: ${areas.join(", ")}` : "",
    bhk ? `Type: ${bhk}` : "",
    budget ? `Budget: up to ${inr(budget)}` : "",
    who.length ? `Commute — ${who.join("; ")}` : "",
  ].filter(Boolean).join(" · ");
}

/** Minutes → "45 min", "1 h 20 min". */
export function minutesLabel(m) {
  if (!Number.isFinite(m)) return "—";
  const v = Math.round(m);
  if (v < 60) return `${v} min`;
  return `${Math.floor(v / 60)} h${v % 60 ? ` ${v % 60} min` : ""}`;
}

/**
 * The CRM standard rent for an area, as deal_reason matches it: the longest
 * area key found inside the area's name. → { r1, r2, r3 } or null.
 */
export function rentFor(rents, label) {
  const name = String(label || "").toLowerCase();
  let best = null;
  for (const r of rents || []) {
    if (r.area && name.includes(r.area) && (!best || r.area.length > best.area.length)) best = r;
  }
  return best;
}

/** "₹38k", "₹1.2L". */
export function inrShort(v) {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return "";
  if (n >= 100000) return `₹${(n / 100000).toFixed(n % 100000 ? 1 : 0)}L`;
  return `₹${Math.round(n / 1000)}k`;
}
