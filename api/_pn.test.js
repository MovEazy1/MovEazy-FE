import { describe, expect, it } from "vitest";
import { GateError, checkQuery, checkRpcArgs, collectAliases, collectReals, openAliases, sealJson, sealText, tokenClaims } from "./_pn.js";

const none = new Set();
const fake = (real) => `5${real.slice(0, 2)}1234${real.slice(-3)}`;
const mapOf = (...reals) => new Map(reals.map((r) => [r, fake(r)]));

describe("swapping numbers in answers", () => {
  it("finds numbers as people write them, and leaves the rest", () => {
    const text = "Call +91 98801-44556 or 9880144557, flat 3 BHK, rent 45000, id MZ-123, ts 1734567890123";
    expect([...collectReals(text)].sort()).toEqual(["9880144556", "9880144557"]);
    const t = sealText(text, mapOf("9880144556", "9880144557"), none);
    expect(t).not.toMatch(/98801-44556|9880144557/);
    expect(t).toContain("+91 5981234556");
    expect(t).toContain("5981234557,");
    expect(t).toContain("rent 45000");
    expect(t).toContain("1734567890123");
  });
  it("inside links and emails, not inside ids or uuids", () => {
    const t = sealText("https://wa.me/919880144556?text=hi 9880144556@ybl", mapOf("9880144556"), none);
    expect(t).toBe("https://wa.me/915981234556?text=hi 5981234556@ybl");
    const u = "123e4567-e89b-12d3-a456-919880144556";
    expect(sealText(u, mapOf("9880144556"), none)).toBe(u);
    expect(sealText("abc9880144556", mapOf("9880144556"), none)).toBe("abc9880144556");
  });
  it("leaves budgets and the person's own numbers", () => {
    expect(sealText("budget 60000-80000", new Map(), none)).toBe("budget 60000-80000");
    expect(sealText("me 9880144556", new Map(), new Set(["9880144556"]))).toBe("me 9880144556");
  });
  it("without a stand-in, never the number", () => {
    expect(sealText("x 9880144556", new Map(), none)).toBe("x 98•••••556");
    expect(sealJson({ n: 9880144556 }, new Map(), none).n).toBe(0);
  });
  it("walks JSON: strings, bare numbers, keys; keeps types", () => {
    const value = [{ phone: "9880144556", n: 9880144557, rent: 45000, map: { "9880144558": 1 }, note: null, ok: true }];
    expect(collectReals(value).size).toBe(3);
    const out = sealJson(value, mapOf("9880144556", "9880144557", "9880144558"), none);
    expect(JSON.stringify(out)).not.toMatch(/988014455[678]/);
    expect(out[0].phone).toBe("5981234556");
    expect(out[0].n).toBe(5981234557);
    expect(out[0].map).toEqual({ "5981234558": 1 });
    expect(out[0].rent).toBe(45000);
    expect(out[0].note).toBeNull();
  });
});

describe("stand-ins back to numbers in requests", () => {
  const back = new Map([["5981234556", "9880144556"]]);
  it("a form saved unchanged writes the real number", () => {
    const body = JSON.stringify({ phone: "5981234556", e164: "+915981234556", name: "A" });
    expect([...collectAliases(body)]).toEqual(["5981234556"]);
    const out = JSON.parse(openAliases(body, back));
    expect(out.phone).toBe("9880144556");
    expect(out.e164).toBe("+919880144556");
  });
  it("filters, as the browser encodes them", () => {
    const q = "select=*&phone=eq.%2B915981234556&x=in.(5981234556)";
    expect([...collectAliases(q, true)]).toEqual(["5981234556"]);
    expect(openAliases(q, back, true)).toBe("select=*&phone=eq.%2B919880144556&x=in.(9880144556)");
  });
  it("unknown 5-numbers and longer digit runs are left alone", () => {
    expect(openAliases("amount 5000000000 id 159812345560", back)).toBe("amount 5000000000 id 159812345560");
  });
});

describe("what a request may ask", () => {
  const ok = (q) => expect(() => checkQuery(q)).not.toThrow();
  const no = (q) => expect(() => checkQuery(q)).toThrow(GateError);
  it("full-number lookups work", () => {
    ok("select=*&phone=eq.9880144556");
    ok("phone=eq.%2B919880144556");
    ok("phone=in.(9880144556,9880144557)");
    ok("phone=is.null");
    ok("or=(name.ilike.*rahul*,phone.eq.9880144556)");
    ok("name=ilike.*9880144556*");
  });
  it("part of a number is refused, every way", () => {
    no("phone=like.98801*");
    no("phone=ilike.*4455*");
    no("phone=gte.9800000000");
    no("phone=eq.98801");
    no("phone=in.(98801,9880144556)");
    no("or=(name.ilike.*rahul*,phone.ilike.*98801*)");
    no("and=(or(phone.like.9*),name.eq.x)");
    no("name=ilike.*98801*");
    no("note=ilike.%25988%25");
    no("note=ilike.*9*8*");
    no("meta->>phone=like.98*");
    no("clients.phone=ilike.98*");
    no("note=fts.9880");
    no("note=gt.call%2098");
    no("order=phone.asc");
    no("not.or=(phone.like.9*)");
  });
  it("ordinary searches and filters still work", () => {
    ok("name=ilike.*rahul*");
    ok("rent=gte.25000&rent=lte.40000");
    ok("created_at=gte.2026-12-01T00:00:00Z");
    ok("code=ilike.*00142*");
    ok("property_id=ilike.MZ-12*");
    ok("status=eq.open&order=created_at.desc&limit=50");
    ok("select=id,name,phone&id=eq.123e4567-e89b-12d3-a456-426614174000");
    ok("city=in.(Bengaluru,Mumbai)");
    ok("email=ilike.amansolanki262%40gmail.com");
    ok("email=like.a1234@b.c");
    no("email=ilike.*262*");
  });
  it("function searches: full numbers and words yes, part of a number no", () => {
    expect(() => checkRpcArgs({ p_q: "9880144556" })).not.toThrow();
    expect(() => checkRpcArgs({ p_q: "rahul" })).not.toThrow();
    expect(() => checkRpcArgs({ p_q: "2 BHK HSR" })).not.toThrow();
    expect(() => checkRpcArgs({ p_id: "98801" })).not.toThrow();
    expect(() => checkRpcArgs({ p_q: "98801" })).toThrow(GateError);
    expect(() => checkRpcArgs({ q: "4455" })).toThrow(GateError);
    expect(() => checkRpcArgs({ p_phone: "988014" })).toThrow(GateError);
  });
});

describe("token claims", () => {
  it("reads the email and id without trusting them", () => {
    const payload = btoa(JSON.stringify({ sub: "u1", email: "a@b.c" })).replace(/=+$/, "");
    expect(tokenClaims(`Bearer x.${payload}.y`)).toEqual({ sub: "u1", email: "a@b.c" });
    expect(tokenClaims("Bearer nonsense")).toBeNull();
    expect(tokenClaims("")).toBeNull();
  });
});
