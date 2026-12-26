/**
 * POST /api/reveal — the real number behind one stand-in, for the person
 * allowed it (number_lock.sql). Authorization: Bearer <their Supabase token>
 *
 *   { number, kind: "show" | "call" | "whatsapp", page }     → pn_reveal
 *   { number, action: "claim", page }                        → pn_claim (staff take an unassigned lead)
 *   { number, action: "connect", page }                      → pn_connect (owner asks MovEazy to connect)
 *
 * Answers what the database says: { ok: true, phone } or { ok: false, reason }.
 */
import { env, json } from "./_razorpay.js";
import { getGate, realsFor } from "./gate.js";

export const config = { runtime: "edge" };

const FN = { reveal: "pn_reveal", claim: "pn_claim", connect: "pn_connect" };

export default async function handler(req) {
  if (req.method !== "POST") return json({ error: "Not found" }, 404);
  const auth = req.headers.get("authorization") || "";
  if (!/^Bearer\s+\S+/i.test(auth)) return json({ ok: false, reason: "signin" }, 401);
  let body = {};
  try { body = (await req.json()) || {}; } catch { /* below */ }
  const action = FN[body.action] ? body.action : "reveal";
  const alias = String(body.number || "").replace(/\D/g, "").slice(-10);
  if (!/^5\d{9}$/.test(alias)) return json({ ok: false, reason: "bad" }, 400);

  let gate, ten;
  try {
    gate = await getGate();
    ten = (await realsFor(new Set([alias]))).get(alias);
  } catch {
    return json({ ok: false, reason: "busy" }, 503);
  }
  if (!ten) return json({ ok: false, reason: "bad" }, 400);

  const page = String(body.page || "").slice(0, 200);
  const args = action === "reveal"
    ? { p_phone: ten, p_kind: ["show", "call", "whatsapp"].includes(body.kind) ? body.kind : "show", p_page: page }
    : { p_phone: ten, p_page: page };
  const r = await fetch(`${env.supabaseUrl}/rest/v1/rpc/${FN[action]}`, {
    method: "POST",
    headers: {
      apikey: req.headers.get("apikey") || env.anonKey,
      authorization: auth,
      "content-type": "application/json",
      "x-mz-gate": gate,
      ...(req.headers.get("x-mz-view-as") ? { "x-mz-view-as": req.headers.get("x-mz-view-as") } : {}),
    },
    body: JSON.stringify(args),
  });
  const out = await r.json().catch(() => null);
  if (!r.ok) {
    if (r.status === 401) return json({ ok: false, reason: "signin" }, 401);
    return json({ ok: false, reason: "error", message: out?.message || "" }, r.status);
  }
  return json(out || { ok: false, reason: "error" });
}
