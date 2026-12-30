// The gateway swaps every number, except in crm_sheet_numbers (the database decides who gets it).
import { afterEach, beforeEach, expect, test, vi } from "vitest";
vi.mock("./_razorpay.js", () => ({ env: { supabaseUrl: "https://db.test", serviceKey: "svc", anonKey: "anon" } }));
import handler from "./gate.js";

const token = `x.${Buffer.from(JSON.stringify({ sub: "u1", email: "someone@x.in", role: "authenticated" })).toString("base64url")}.y`;
const json = (v, status = 200) => new Response(JSON.stringify(v), { status, headers: { "content-type": "application/json" } });
let status;
beforeEach(() => {
  status = 200;
  vi.stubGlobal("fetch", vi.fn(async (url) => {
    if (url.endsWith("/pn_gateway_keys")) return json({ gate: "g" });
    if (url.endsWith("/pn_visible_numbers")) return json([]);
    if (url.endsWith("/pn_aliases_for")) return json({ 9880144556: "5981234556" });
    return json({ a: "+919880144556" }, status);
  }));
});
afterEach(() => vi.unstubAllGlobals());
const ask = async (path) => (await handler(new Request("https://m.test/api/gate", { method: "POST", body: "{}", headers: { "x-mz-path": path, authorization: `Bearer ${token}` } }))).text();

test("the sheet's numbers come as they are", async () => { expect(await ask("rpc/crm_sheet_numbers")).toContain("9880144556"); });
test("an error from it is still swapped", async () => { status = 400; expect(await ask("rpc/crm_sheet_numbers")).not.toContain("9880144556"); });
test.each(["crm_clients?select=*", "rpc/crm_sheet_people", "rpc/crm_sheet_numbers_x", "rpc/crm_sheet_numbers/", "crm_clients?select=rpc/crm_sheet_numbers"])("%s is swapped", async (p) => {
  const t = await ask(p);
  expect(t).toContain("5981234556");
  expect(t).not.toContain("9880144556");
});
