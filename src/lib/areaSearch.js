/**
 * Google-style search over the areas list (lib/areas.js): every area picker —
 * partner app, tenant site, CRM — ranks its matches with searchAreas, so
 * "hsr" gives HSR, then HSR Extension, and never a far-off place.
 *
 * Best first:
 *   1  the name itself ("hsr" → HSR), or a nickname of it ("ecity" → Electronic City)
 *   2  the name starts with it ("kora" → Koramangala, "sector43" → Sector 43)
 *   3  a word in it starts with it ("west" → Andheri West, "43" → Sector 43)
 *   4  its initials ("gcr" → Golf Course Road, "jpn" → JP Nagar)
 *   5  the typed text holds the name ("hsr layout sector 2" → HSR)
 *   6  it is inside the name ("gaon" → Goregaon East)
 *   7  a slip of the keys ("hrs" → HSR, "koramangla" → Koramangala)
 * Slips count only when nothing else matched. Then: shorter first among
 * names that start with it (Sector 4 before Sector 42), else A–Z. Instant: no network, a few
 * hundred names at most.
 */

const norm = (s) => String(s ?? "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const compact = (s) => norm(s).replace(/ /g, "");

/**
 * Common short names, by what people type → the list's name (only used when
 * that name is on the list being searched).
 */
const NICKNAMES = {
  ecity: "Electronic City", "e city": "Electronic City", ec: "Electronic City", "electronics city": "Electronic City",
  kormangala: "Koramangala", kmg: "Koramangala",
  "indira nagar": "Indiranagar", hal: "Indiranagar",
  wf: "Whitefield", "white field": "Whitefield",
  "btm layout": "BTM", "hsr layout": "HSR",
  "marathalli": "Marathahalli", "mahadevapura": "Mahadevpura",
  "bg road": "Bannerghatta Rd", "bannerghatta road": "Bannerghatta Rd",
  "kadubeesanahalli": "KADUBESANAHALLI", kadubisanahalli: "KADUBESANAHALLI",
  hitech: "HITEC City", "hitech city": "HITEC City", "hi tech city": "HITEC City", fd: "Financial District",
  bkc: "Bandra East", "navi mumbai": "Vashi",
  kp: "Koregaon Park", "magarpatta city": "Magarpatta", "hinjawadi": "Hinjewadi", "phase 1 hinjewadi": "Hinjewadi",
  gk: "Greater Kailash", cp: "Connaught Place",
  "golf course ext": "Golf Course Extension Road", gcer: "Golf Course Extension Road", gcr: "Golf Course Road",
  "cyberhub": "Cyber City", "cyber hub": "Cyber City", "noida ext": "Noida Extension", "greno": "Greater Noida",
};
const NICK = Object.entries(NICKNAMES).map(([k, v]) => [compact(k), compact(v)]);

/** Edit distance with swaps (Damerau–Levenshtein, restricted), stopping early past `max`. */
function slips(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev2 = null;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i += 1) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (prev2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2] + 1);
      cur.push(v);
      if (v < best) best = v;
    }
    if (best > max) return max + 1;
    prev2 = prev;
    prev = cur;
  }
  return prev[b.length];
}

/** A name, ready to compare: { n: "hsr extension", c: "hsrextension", words }. Kept per name. */
const prepared = new Map();
function prep(name) {
  let p = prepared.get(name);
  if (!p) {
    const n = norm(name);
    p = { n, c: n.replace(/ /g, ""), words: n ? n.split(" ") : [] };
    if (prepared.size > 5000) prepared.clear();
    prepared.set(name, p);
  }
  return p;
}

/** How a name matches the typed text, short of a slip: [tier, position], or null. */
function scoreName({ n, c, words }, q, qc) {
  if (!c) return null;
  if (c === qc) return [1, 0];
  if (NICK.some(([k, v]) => k === qc && v === c)) return [1, 0];
  if (c.startsWith(qc)) return [2, 0];
  for (let k = 1; k < words.length; k += 1) {
    if (words[k].startsWith(q) || words[k].startsWith(qc)) return [3, k];
  }
  if (qc.length >= 2 && words.length > 1 && words.map((w) => w[0]).join("").startsWith(qc)) return [4, 0];
  if (NICK.some(([k, v]) => v === c && k.startsWith(qc) && qc.length >= 3)) return [4, 1];
  if (c.length >= 2 && ` ${q} `.includes(` ${n} `)) return [5, 0];
  const i = c.indexOf(qc);
  if (qc.length >= 2 && i > 0) return [6, i];
  return null;
}

/** A slip of the keys ("hrs" for HSR): how many, or null if too many. */
function slipName({ c, words }, qc) {
  if (!c || qc.length < 3) return null;
  const max = qc.length >= 6 ? 2 : 1;
  // Against the whole name, its start, or any word (as long as what was typed).
  const parts = [c, c.slice(0, qc.length), ...words, ...words.map((w) => w.slice(0, qc.length))];
  let d = max + 1;
  for (const p of parts) if (p.length >= 2 && Math.abs(p.length - qc.length) <= max) d = Math.min(d, slips(qc, p, max));
  return d <= max ? d : null;
}

/**
 * The names matching `query`, best first. `exclude`: names already picked.
 * An empty query gives [] (callers show their chips / popular areas instead).
 */
export function searchAreas(query, names = [], { limit = 8, exclude = [] } = {}) {
  const q = norm(query);
  const qc = q.replace(/ /g, "");
  if (!qc) return [];
  const skip = new Set(exclude.map((x) => norm(x)));
  const pool = [];
  const seen = new Set();
  for (const name of names) {
    const p = prep(name);
    if (!p.n || skip.has(p.n) || seen.has(p.n)) continue;
    seen.add(p.n);
    pool.push([name, p]);
  }
  let hits = [];
  for (const [name, p] of pool) {
    const s = scoreName(p, q, qc);
    if (s) hits.push({ name, tier: s[0], at: s[1], len: p.n.length });
  }
  // Slips of the keys only when nothing closer matched: "hsr" is never "Harlur".
  if (!hits.length) {
    for (const [name, p] of pool) {
      const d = slipName(p, qc);
      if (d != null) hits.push({ name, tier: 7, at: d, len: p.n.length });
    }
  }
  // Shorter first among names that start with it (HSR before HSR Extension) or slips; else A–Z.
  hits = hits.sort((a, b) => a.tier - b.tier || a.at - b.at || ((a.tier === 2 || a.tier === 7) && a.len - b.len) || a.name.localeCompare(b.name));
  return hits.slice(0, limit).map((h) => h.name);
}

/** The words to show for "nothing matches". */
export function noAreaMatch(query, cityLabel = "") {
  const q = String(query ?? "").trim();
  return `No area called “${q}”${cityLabel ? ` in ${cityLabel}` : ""} — pick the closest one.`;
}

/** Splits a name around the typed text, for bolding the match: [before, match, after] (match "" if none). */
export function matchParts(name, query) {
  const s = String(name ?? "");
  const q = String(query ?? "").trim().toLowerCase();
  const i = q ? s.toLowerCase().indexOf(q) : -1;
  return i < 0 ? [s, "", ""] : [s.slice(0, i), s.slice(i, i + q.length), s.slice(i + q.length)];
}
