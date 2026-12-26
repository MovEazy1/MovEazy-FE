/**
 * The number lock, browser side (number_lock.sql, api/gate.js).
 *
 * Accounts that can see other people's numbers (staff, partners, owners,
 * society members, vendors) must reach the database through /api/gate, which
 * answers with stand-ins (598xxxx556) instead of numbers. The database tells us
 * so by turning a direct call away (403 MZGATE); from then on this device
 * sends that account's calls through the gateway, and the number guard runs.
 *
 * The owner's two accounts are never gated.
 */

const KEY = "mz-gate";
const FULL = new Set(["yatharth200018@gmail.com", "yatharthinstinct@gmail.com"]);
const listeners = new Set();

function claimsOf(auth) {
  const part = String(auth || "").replace(/^Bearer\s+/i, "").split(".")[1];
  if (!part) return null;
  try {
    const b = part.replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(decodeURIComponent(escape(atob(b + "===".slice((b.length + 3) % 4)))));
  } catch {
    return null;
  }
}

const readGated = () => { try { return localStorage.getItem(KEY) || ""; } catch { return ""; } };

/** Is this account's traffic gated on this device? */
export function isGated(uid) {
  return Boolean(uid) && readGated() === uid;
}

function setGated(uid) {
  try { localStorage.setItem(KEY, uid); } catch { /* storage blocked: the 403 retry still works */ }
  listeners.forEach((fn) => fn(uid));
}

/** Hear when this device learns an account is gated (to start the number guard). */
export function onGated(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

const headerOf = (init, name) => {
  const h = init?.headers;
  if (!h) return "";
  if (typeof h.get === "function") return h.get(name) || "";
  const k = Object.keys(h).find((x) => x.toLowerCase() === name);
  return k ? h[k] : "";
};

let guard = null;
/** The number guard, started once (before the gateway's first answer is drawn). */
export function ensureGuard() {
  if (typeof document === "undefined") return Promise.resolve();
  guard ||= import("./numberGuard").then((m) => { if (!m.numbersHidden()) m.startNumberGuard((n, o) => askNumber(n, o)); });
  return guard.catch(() => { guard = null; });
}

async function viaGate(path, init) {
  const headers = new Headers(init?.headers);
  headers.set("x-mz-path", path);
  const [res] = await Promise.all([fetch("/api/gate", { ...init, headers }), ensureGuard()]);
  return res;
}

/**
 * The client's fetch, gate-aware: REST calls of a gated account go through
 * /api/gate; a direct call turned away with MZGATE marks the account gated and
 * is sent again through the gateway.
 */
export async function gatedFetch(input, init, send) {
  const href = String(input?.url ?? input);
  const at = href.indexOf("/rest/v1/");
  if (at < 0 || typeof window === "undefined") return send(input, init);
  const claims = claimsOf(headerOf(init, "authorization"));
  const uid = claims?.role === "authenticated" ? String(claims.sub || "") : "";
  if (!uid || FULL.has(String(claims.email || "").toLowerCase())) return send(input, init);
  const path = href.slice(at + "/rest/v1/".length);
  if (isGated(uid)) return viaGate(path, init);

  const res = await send(input, init);
  if (res.status !== 403) return res;
  let body = "";
  try { body = await res.clone().text(); } catch { return res; }
  if (!body.includes("MZGATE")) return res;
  setGated(uid);
  return viaGate(path, init);
}

/* ── Asking for a number ───────────────────────────────────────────────────── */

let tokenFn = async () => "";
/** supabase.js hands over how to read the current access token. */
export function setTokenSource(fn) { tokenFn = fn; }

/**
 * The real number behind a stand-in: { ok, phone } or { ok: false, reason }
 * ('claim', 'owner', 'not_yours', 'signin', 'bad', 'busy', 'error').
 */
export async function askNumber(standIn, { kind = "show", action = "reveal", page } = {}) {
  const token = await tokenFn().catch(() => "");
  if (!token) return { ok: false, reason: "signin" };
  try {
    const r = await fetch("/api/reveal", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({ number: standIn, kind, action, page: page ?? (typeof location !== "undefined" ? location.pathname : "") }),
    });
    return (await r.json().catch(() => null)) || { ok: false, reason: "error" };
  } catch {
    return { ok: false, reason: "busy" };
  }
}

/** Is this page under the lock (stand-ins may be on it)? */
export const lockOn = () => Boolean(guard);
/** A local 10-digit number that's valid here: a mobile, or a stand-in while the lock is on. */
export const validLocal = (d) => /^[6-9]\d{9}$/.test(d) || (Boolean(guard) && /^5\d{9}$/.test(d));

/** A stand-in (as the gateway sends them), with or without +91 / 91. */
export const isStandIn = (v) => /^(?:\+?91)?5\d{9}$/.test(String(v ?? "").replace(/[\s-]/g, ""));

/**
 * A Call or WhatsApp address with its stand-in swapped for the real number,
 * asked the way a tap asks (logged; refused when not theirs: then ""). Any
 * other address comes back as it is. For screens that dial from code.
 */
export async function contactUrl(url) {
  const m = /^(?:tel:|https?:\/\/(?:wa\.me\/|api\.whatsapp\.com\/send\/?\?phone=))\+?(?:91)?(5\d{9})(?!\d)/i.exec(String(url || ""));
  if (!m || !guard) return url;
  const mod = await guard.then(() => import("./numberGuard"));
  const phone = await mod.requestNumber(m[1], /^tel:/i.test(url) ? "call" : "whatsapp");
  return phone ? url.replace(m[1], phone) : "";
}

/** Dial or open a contact address from code (location.href = tel:…), stand-ins resolved first. */
export async function goContact(url, tab = null) {
  const real = await contactUrl(url);
  if (!real) { tab?.close?.(); return false; }
  if (tab) tab.location.href = real; else window.location.href = real;
  return true;
}
