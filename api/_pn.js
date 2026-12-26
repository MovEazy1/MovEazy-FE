/**
 * The number lock's server side (number_lock.sql): swapping phone numbers for
 * stand-ins and back, and the checks on what a request may ask.
 *
 * A stand-in starts with 5 (no Indian mobile does), keeps the first two and
 * last three digits and has four random ones: 9880144556 → 598xxxx556. It is
 * still a 10-digit number, so every screen that formats, compares or links a
 * number keeps working; the browser's number guard shows it as 98•••••556 and
 * asks the server for the real one when tapped. The pairs live in the database
 * (pn_private.aliases), readable only by the gateway.
 *
 * Pure functions: they run on Vercel's edge and in tests.
 */

export const FULL_VIEWERS = new Set(["yatharth200018@gmail.com", "yatharthinstinct@gmail.com"]);

const dec = new TextDecoder();
const digitsOf = (s) => String(s).replace(/\D/g, "");

/* ── Finding numbers ───────────────────────────────────────────────────────── */

// Indian mobiles as people write them, not inside a longer word, id or number.
const MOBILE = /(?<![0-9A-Za-z_-])(?:\+?91[\s-]?|0)?([6-9]\d{4}[\s-]?\d{5}|[6-9]\d{3}[\s-]\d{3}[\s-]\d{3}|[6-9]\d{2}[\s-]\d{3}[\s-]\d{4})(?![0-9A-Za-z_-])/g;
// Stand-ins, in requests: 5 and nine digits, optionally after 91 / +91.
const ALIAS = /(?<![0-9])(?:\+?91)?(5\d{9})(?![0-9])/g;
const ALIAS_URL = /(?<![0-9])(?:(?:%2B|\+)?91)?(5\d{9})(?![0-9])/gi;
/** "60000-80000" is a budget, not a number. */
const isRange = (m) => /^\d{5}[\s-]\d{5}$/.test(m) && Number(m.slice(0, 5)) % 500 === 0 && Number(m.slice(6)) % 500 === 0;

function eachMobile(text, fn) {
  if (typeof text !== "string" || !/[6-9]/.test(text)) return;
  for (const m of text.matchAll(MOBILE)) {
    if (isRange(m[1])) continue;
    fn(digitsOf(m[1]).slice(-10), m);
  }
}

/** Every real mobile in a JSON value (strings, keys, bare numbers). */
export function collectReals(value, into = new Set()) {
  if (typeof value === "string") eachMobile(value, (ten) => into.add(ten));
  else if (typeof value === "number") {
    const s = String(value);
    if (Number.isInteger(value) && /^(?:91)?[6-9]\d{9}$/.test(s)) into.add(s.slice(-10));
  } else if (Array.isArray(value)) value.forEach((v) => collectReals(v, into));
  else if (value && typeof value === "object") for (const [k, v] of Object.entries(value)) { collectReals(k, into); collectReals(v, into); }
  return into;
}

/** Text with every mobile swapped for its stand-in (map: real → alias). Visible ones stay. */
export function sealText(text, map, visible) {
  if (typeof text !== "string" || !/[6-9]/.test(text)) return text;
  return text.replace(MOBILE, (all, core) => {
    if (isRange(core)) return all;
    const ten = digitsOf(core).slice(-10);
    if (visible.has(ten)) return all;
    const alias = map.get(ten);
    // No stand-in (the database didn't answer): never let the number through.
    if (!alias) return `${ten.slice(0, 2)}•••••${ten.slice(-3)}`;
    return all.slice(0, all.length - core.length) + alias;
  });
}

/** A JSON value with every mobile swapped; bare numbers stay numbers. */
export function sealJson(value, map, visible) {
  if (typeof value === "string") return sealText(value, map, visible);
  if (typeof value === "number") {
    const s = String(value);
    if (Number.isInteger(value) && /^(?:91)?[6-9]\d{9}$/.test(s)) {
      const ten = s.slice(-10);
      if (visible.has(ten)) return value;
      const alias = map.get(ten);
      return alias ? Number(alias) : 0;
    }
    return value;
  }
  if (Array.isArray(value)) return value.map((v) => sealJson(v, map, visible));
  if (value && typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[sealText(k, map, visible)] = sealJson(v, map, visible);
    return out;
  }
  return value;
}

/** Stand-ins in some request text (body, or a query string when url is true). */
export function collectAliases(text, url = false) {
  const out = new Set();
  if (typeof text === "string" && text.includes("5")) for (const m of text.matchAll(url ? ALIAS_URL : ALIAS)) out.add(m[1]);
  return out;
}

/** Stand-ins back to real numbers (map: alias → real); unknown 5-numbers are left as they are. */
export function openAliases(text, map, url = false) {
  if (typeof text !== "string" || !map.size) return text;
  return text.replace(url ? ALIAS_URL : ALIAS, (all, alias) => (map.has(alias) ? all.slice(0, all.length - 10) + map.get(alias) : all));
}

export class GateError extends Error {
  constructor(message, code = "MZPART", status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

/* ── What a request may ask ────────────────────────────────────────────────── */

const PHONE_COL = /phone|mobile|whatsapp|contact|msisdn|(^|_)tel($|_)/i;
const SEARCH_OPS = new Set(["like", "ilike", "match", "imatch", "fts", "plfts", "phfts", "wfts", "sl", "sr", "nxl", "nxr", "adj"]);
const RANGE_OPS = new Set(["gt", "gte", "lt", "lte"]);
const EQUAL_OPS = new Set(["eq", "neq", "is", "in", "isdistinct"]);
// Columns whose values are codes and ids, where searching digits is normal (BLR-HSR-00142).
const CODE_COL = /(^|_)(id|ids|code|no|pincode|pin|slug|token|key|ref)$/i;
const NOT_A_PARAM = new Set(["select", "limit", "offset", "on_conflict", "columns"]);
const PART_WORDS = "To find someone by number, type the full 10-digit number.";

const isFullMobile = (s) => /^(?:\+?91[\s-]?|0)?[5-9]\d{9}$/.test(String(s).replace(/[\s-]/g, ""));
const isPlainNumber = (s) => /^-?\d+(\.\d+)?$/.test(s);
const isDateish = (s) => /^\d{4}-\d{2}-\d{2}([T ][\d:.]+(Z|[+-]\d{2}:?\d{2})?)?$/.test(s);

/** Split "a.eq.1,or(b.gt.2,c.lt.3)" at top-level commas (quotes and brackets respected). */
function splitTop(s) {
  const out = [];
  let depth = 0, quoted = false, cur = "";
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '"' && s[i - 1] !== "\\") quoted = !quoted;
    else if (!quoted && (ch === "(" || ch === "{")) depth++;
    else if (!quoted && (ch === ")" || ch === "}")) depth--;
    if (ch === "," && depth === 0 && !quoted) { out.push(cur); cur = ""; } else cur += ch;
  }
  if (cur) out.push(cur);
  return out;
}

const unquote = (v) => v.replace(/^"(.*)"$/s, "$1").replace(/\\"/g, '"');

/** One condition: column, operator (maybe with not.), value. */
function checkCondition(col, opValue) {
  let rest = opValue;
  if (rest.startsWith("not.")) rest = rest.slice(4);
  const dot = rest.indexOf(".");
  let op = dot < 0 ? rest : rest.slice(0, dot);
  let value = dot < 0 ? "" : rest.slice(dot + 1);
  const lang = /^(\w+)\(.*\)$/.exec(op);
  const anyAll = /^(\w+)\((any|all)\)$/.exec(op);
  if (anyAll) op = anyAll[1];
  else if (lang) op = lang[1];
  value = unquote(value);
  const column = col.replace(/::\w+$/, "");

  if (PHONE_COL.test(column)) {
    if (!EQUAL_OPS.has(op)) throw new GateError(PART_WORDS);
    if (op === "is") return;
    const items = op === "in" ? splitTop(value.replace(/^\((.*)\)$/s, "$1")).map(unquote) : [value];
    if (items.some((v) => v !== "" && !isFullMobile(v))) throw new GateError(PART_WORDS);
    return;
  }
  if (CODE_COL.test(column.split(/->>?/).pop())) return;
  // like / ilike with no wildcard is an exact match (an email, a name): same as eq.
  if ((op === "like" || op === "ilike") && !/[*%]/.test(value)) return;
  if (SEARCH_OPS.has(op) || (anyAll && op !== "eq")) {
    const digits = digitsOf(value.replace(/[%*]/g, ""));
    if (digits && !(digits.length >= 10 && isFullMobile(value.replace(/[%*\s]/g, "")))) throw new GateError(PART_WORDS);
    return;
  }
  if (RANGE_OPS.has(op)) {
    if (/\d/.test(value) && !isPlainNumber(value) && !isDateish(value)) throw new GateError(PART_WORDS);
  }
}

const OP_SEG = /^(not|eq|neq|gt|gte|lt|lte|like|ilike|match|imatch|in|is|isdistinct|fts|plfts|phfts|wfts|cs|cd|ov|sl|sr|nxl|nxr|adj)(\(.*\))?$/;

/** A logic tree: "(a.eq.1,or(b.ilike.*x*,c.gt.2))". */
function checkLogic(tree) {
  const inner = tree.replace(/^\((.*)\)$/s, "$1");
  for (const part of splitTop(inner)) {
    const m = /^(not\.)?(or|and)(\(.*\))$/s.exec(part);
    if (m) { checkLogic(m[3]); continue; }
    const segs = part.split(".");
    let i = 1;
    while (i < segs.length && !OP_SEG.test(segs[i])) i++;
    if (i >= segs.length) continue;
    checkCondition(segs.slice(0, i).join("."), segs.slice(i).join("."));
  }
}

/** Throws GateError when a query string asks for part of a number. */
export function checkQuery(search) {
  const params = new URLSearchParams(search);
  for (const [key, value] of params) {
    if (NOT_A_PARAM.has(key)) continue;
    if (key === "order" || key.endsWith(".order")) {
      if (value.split(",").some((part) => PHONE_COL.test(part.split(".")[0]))) throw new GateError("Lists can't be sorted by number.");
      continue;
    }
    if (/^(?:.*\.)?(not\.)?(or|and)$/.test(key)) { checkLogic(value); continue; }
    checkCondition(key, value);
  }
}

const SEARCH_PARAM = /^(p_)?(q|query|search|term|text|needle|phone|mobile|number|s|filter|keyword)$/i;
/** Throws GateError when a function call searches with part of a number. */
export function checkRpcArgs(args) {
  if (!args || typeof args !== "object" || Array.isArray(args)) return;
  for (const [key, value] of Object.entries(args)) {
    if (typeof value !== "string" || !SEARCH_PARAM.test(key)) continue;
    const digits = digitsOf(value);
    if (!digits) continue;
    if (digits.length >= 10 && isFullMobile(value.replace(/[^\d+]/g, ""))) continue;
    if (digits.length <= 3 && /[A-Za-z]/.test(value)) continue; // "2 BHK HSR"
    throw new GateError(PART_WORDS);
  }
}

const unb64url = (s) => {
  const b = s.replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(b + "===".slice((b.length + 3) % 4)), (c) => c.charCodeAt(0));
};
/** The signed-in person in a bearer token (not verified here: the database verifies it). */
export function tokenClaims(authHeader) {
  const token = String(authHeader || "").replace(/^Bearer\s+/i, "");
  const part = token.split(".")[1];
  if (!part) return null;
  try {
    return JSON.parse(dec.decode(unb64url(part)));
  } catch {
    return null;
  }
}
