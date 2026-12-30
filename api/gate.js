/**
 * /api/gate — the database, for everyone who can see other people's numbers
 * (number_lock.sql). The browser sends its usual Supabase REST request here,
 * with the path in `x-mz-path` (e.g. "crm_clients?select=*"); this sends it on
 * with the gateway's header and answers with every phone number swapped for
 * its stand-in (598xxxx556, see _pn.js). Stand-ins in the request (a form saved
 * unchanged, a filter) go back to the real numbers first. Asking for part of a
 * number is refused.
 *
 * The person's own numbers and MovEazy's stay as they are. The owner's two
 * accounts never come here; if they do, nothing is swapped (the database still
 * checks their sign-in).
 *
 * One answer keeps its numbers: crm_sheet_numbers, the Priority closures sheet's
 * contact numbers. The database gives it only to the people named for it
 * (sheet_numbers.sql) and answers null to everybody else.
 */
import { env } from "./_razorpay.js";
import { FULL_VIEWERS, GateError, checkQuery, checkRpcArgs, collectAliases, collectReals, openAliases, sealJson, sealText, tokenClaims } from "./_pn.js";

export const config = { runtime: "edge" };

const OPEN_RPC = "rpc/crm_sheet_numbers";

const KEEP_REQUEST = ["apikey", "authorization", "content-type", "prefer", "accept", "range", "range-unit", "accept-profile", "content-profile", "x-client-info", "x-mz-view-as"];
const KEEP_RESPONSE = ["content-type", "content-range", "preference-applied", "location", "range-unit"];

const asService = (fn, args) =>
  fetch(`${env.supabaseUrl}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: { apikey: env.serviceKey, authorization: `Bearer ${env.serviceKey}`, "content-type": "application/json" },
    body: JSON.stringify(args),
  }).then((r) => { if (!r.ok) throw new Error(`${fn} ${r.status}`); return r.json(); });

let gateAt = 0;
let gateP = null;
/** The gateway's header value, kept for ten minutes. */
export function getGate() {
  if (!gateP || Date.now() - gateAt > 600000) {
    gateAt = Date.now();
    gateP = asService("pn_gateway_keys", {}).then((k) => { if (!k?.gate) throw new Error("no gate"); return k.gate; });
    gateP.catch(() => { gateP = null; });
  }
  return gateP;
}

// real ↔ stand-in, remembered by this instance.
const toAlias = new Map();
const toReal = new Map();
const remember = (real, alias) => {
  if (toAlias.size > 200000) { toAlias.clear(); toReal.clear(); }
  toAlias.set(real, alias);
  toReal.set(alias, real);
};

export async function aliasesFor(reals) {
  const missing = [...reals].filter((r) => !toAlias.has(r));
  for (let i = 0; i < missing.length; i += 2000) {
    const got = await asService("pn_aliases_for", { p_reals: missing.slice(i, i + 2000) });
    for (const [real, alias] of Object.entries(got || {})) remember(real, alias);
  }
  return new Map([...reals].filter((r) => toAlias.has(r)).map((r) => [r, toAlias.get(r)]));
}

export async function realsFor(aliases) {
  const missing = [...aliases].filter((a) => !toReal.has(a));
  if (missing.length) {
    const got = await asService("pn_reals_for", { p_aliases: missing });
    for (const [alias, real] of Object.entries(got || {})) remember(real, alias);
  }
  return new Map([...aliases].filter((a) => toReal.has(a)).map((a) => [a, toReal.get(a)]));
}

const visibleCache = new Map();
/** The person's own numbers and MovEazy's, kept for five minutes per person. */
async function visibleFor(sub, headers, gate) {
  const hit = visibleCache.get(sub);
  if (hit && Date.now() - hit.at < 300000) return hit.set;
  let list = [];
  try {
    const r = await fetch(`${env.supabaseUrl}/rest/v1/rpc/pn_visible_numbers`, {
      method: "POST",
      headers: { apikey: headers.get("apikey") || env.anonKey, authorization: headers.get("authorization"), "content-type": "application/json", "x-mz-gate": gate },
      body: "{}",
    });
    if (r.ok) list = (await r.json()) || [];
  } catch { /* none: everything swapped, which is safe */ }
  const set = new Set(list);
  if (visibleCache.size > 5000) visibleCache.clear();
  visibleCache.set(sub, { at: Date.now(), set });
  return set;
}

const pgError = (e) =>
  new Response(JSON.stringify({ code: e.code, message: e.message, details: null, hint: null }), {
    status: e.status || 400,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

export default async function handler(req) {
  const rawPath = req.headers.get("x-mz-path") || "";
  if (!/^[A-Za-z0-9_]/.test(rawPath) || rawPath.includes("..")) return pgError(new GateError("Not found", "MZPATH", 404));
  if (!env.supabaseUrl || !env.serviceKey) return pgError(new GateError("The gateway isn't set up.", "MZSETUP", 503));

  const claims = tokenClaims(req.headers.get("authorization"));
  const full = claims && FULL_VIEWERS.has(String(claims.email || "").toLowerCase());

  let gate;
  try { gate = await getGate(); } catch { return pgError(new GateError("Please try again in a moment.", "MZKEYS", 503)); }

  const q = rawPath.indexOf("?");
  const path = q < 0 ? rawPath : rawPath.slice(0, q);
  let search = q < 0 ? "" : rawPath.slice(q + 1);
  let body = ["GET", "HEAD"].includes(req.method) ? null : await req.text();

  try {
    if (!full) {
      const wanted = new Set([...collectAliases(search, true), ...collectAliases(body)]);
      if (wanted.size) {
        const map = await realsFor(wanted);
        search = openAliases(search, map, true);
        body = openAliases(body, map);
      }
      checkQuery(search);
      if (path.startsWith("rpc/")) {
        let args = null;
        try { args = body ? JSON.parse(body) : Object.fromEntries(new URLSearchParams(search)); } catch { args = null; }
        checkRpcArgs(args);
      }
    }
  } catch (e) {
    if (e instanceof GateError) return pgError(e);
    return pgError(new GateError("Please try again in a moment.", "MZBUSY", 503));
  }

  const headers = new Headers();
  for (const h of KEEP_REQUEST) { const v = req.headers.get(h); if (v) headers.set(h, v); }
  headers.set("x-mz-gate", gate);
  const upstream = await fetch(`${env.supabaseUrl}/rest/v1/${path}${search ? `?${search}` : ""}`, { method: req.method, headers, body });

  const out = new Headers({ "cache-control": "no-store" });
  for (const h of KEEP_RESPONSE) { const v = upstream.headers.get(h); if (v) out.set(h, v); }
  if (req.method === "HEAD" || upstream.status === 204) return new Response(null, { status: upstream.status, headers: out });

  const type = upstream.headers.get("content-type") || "";
  const text = await upstream.text();
  if (full || !text || (path === OPEN_RPC && upstream.ok)) return new Response(text, { status: upstream.status, headers: out });

  const visible = claims?.sub ? await visibleFor(claims.sub, req.headers, gate) : new Set();
  let parsed;
  let isJson = /json/.test(type);
  if (isJson) { try { parsed = JSON.parse(text); } catch { isJson = false; } }
  const reals = isJson ? collectReals(parsed) : collectReals(text);
  for (const v of visible) reals.delete(v);
  let map = new Map();
  if (reals.size) { try { map = await aliasesFor(reals); } catch { /* sealed as dots below: never the number */ } }
  const sealed = isJson ? JSON.stringify(sealJson(parsed, map, visible)) : sealText(text, map, visible);
  return new Response(sealed, { status: upstream.status, headers: out });
}
