// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { linkNumber, maskText, numbersHidden, requestNumber, safeText, startNumberGuard } from "./numberGuard";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const masked = (t) => maskText(t).text;
// Stand-ins as the gateway sends them: 5 + first two + four + last three.
const A = "5981234556";   // stands for 9880144556
const B = "5961234661";   // stands for 9666666661
const REAL = { [A]: "9880144556", [B]: "9666666661" };

describe("finding stand-ins", () => {
  it("masks stand-ins however a screen writes them", () => {
    for (const n of [A, "59812 34556", "+91 5981234556", "+91-59812-34556", "915981234556", "598-123-4556", "5981 234 556"])
      expect(masked(`Call ${n} now`)).toBe("Call 98•••••556 now");
    expect(masked(`${A}, ${B}`)).toBe("98•••••556, 96•••••661");
  });
  it("leaves real numbers (own, typed) and everything else alone", () => {
    for (const t of ["9880144556", "₹60,000", "60000-80000", "BLR-HSR-00142", "2026-12-19", "560102", "5123456", "59812345567", "a3f9-5981234556-x",
      "MZ-5981234556", "aaaaaaaa-0000-0000-0000-598123455601"]) expect(masked(t)).toBe(t);
  });
  it("shows numbers already revealed", () => {
    expect(maskText(`x ${A}`, new Map([[A, "9880144556"]])).text).toBe("x 9880144556");
  });
  it("reads Call and WhatsApp links, not share links", () => {
    expect(linkNumber(`tel:+91${A}`)).toEqual({ kind: "call", phone: A });
    expect(linkNumber(`https://wa.me/91${A}?text=hi`)).toEqual({ kind: "whatsapp", phone: A });
    expect(linkNumber("https://wa.me/?text=hi")).toBe(null);
    expect(linkNumber("/crm/clients")).toBe(null);
  });
});

describe("on the page", () => {
  let box, root, asks, answer, stop;
  const set = (p) => act(async () => { window.dispatchEvent(new CustomEvent("set", { detail: p })); });
  function Page() {
    const [s, setS] = useState({ phone: A, name: "Asha", extra: false });
    useEffect(() => {
      const on = (e) => setS((x) => ({ ...x, ...e.detail }));
      window.addEventListener("set", on);
      return () => window.removeEventListener("set", on);
    }, []);
    return (
      <div>
        <span id="n">{s.phone}</span>
        <p id="mix">{s.name} · {s.phone}</p>
        <button id="row" onClick={() => asks.push(["row"])}><b id="inrow">{s.phone}</b></button>
        <a id="call" href={`tel:+91${s.phone}`}>Call</a>
        <a id="wa" href={`https://wa.me/91${s.phone}?text=hi`}>{s.phone}</a>
        <input id="ctl" value={s.phone} onChange={(e) => setS((x) => ({ ...x, phone: e.target.value }))} />
        <span id="title" title={`Number ${s.phone}`}>t</span>
        <span id="own">9000000001</span>
        {s.extra && <em id="late">{`+91 ${B}`}</em>}
      </div>
    );
  }
  const $ = (id) => document.getElementById(id);
  const tick = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  beforeEach(async () => {
    asks = [];
    answer = (n) => ({ ok: true, phone: REAL[n] });
    box = document.body.appendChild(document.createElement("div"));
    root = createRoot(box);
    await act(async () => root.render(<Page />));
    stop = startNumberGuard(async (n, o) => { asks.push([n, o]); return answer(n, o); });
  });
  afterEach(async () => { stop(); await act(async () => root.unmount()); box.remove(); document.querySelector(".nh-toast")?.remove(); vi.restoreAllMocks(); });

  it("masks every stand-in at once, wherever it is; real numbers stay", () => {
    expect($("n").textContent).toBe("98•••••556");
    expect($("mix").textContent).toBe("Asha · 98•••••556");
    expect($("inrow").textContent).toBe("98•••••556");
    expect($("title").getAttribute("title")).toBe("Number 98•••••556");
    expect($("own").textContent).toBe("9000000001");
    expect($("n").getAttribute("data-nh-label")).toBe("Show");
    expect($("ctl").hasAttribute("data-nh-in")).toBe(true);
    expect($("ctl").value).toBe(A);  // a save sends the stand-in; the server keeps the real number
    expect(asks).toEqual([]);
    expect(numbersHidden() && safeText(`x ${A}`)).toBe("x 98•••••556");
  });
  it("masks what appears or changes later", async () => {
    await set({ extra: true, phone: B });
    await tick();
    expect($("late").textContent).toBe("96•••••661");
    expect($("n").textContent).toBe("96•••••661");
    expect($("call").getAttribute("href")).toBe("#call");
    await set({ phone: "no number" });
    await tick();
    expect($("n").textContent).toBe("no number");
    expect($("n").hasAttribute("data-nh")).toBe(false);
  });
  it("a tap asks the server and shows the real number everywhere; React carries on", async () => {
    $("n").click();
    await tick();
    expect(asks).toEqual([[A, { kind: "show" }]]);
    expect($("n").textContent).toBe("9880144556");
    expect($("mix").textContent).toBe("Asha · 9880144556");
    expect($("call").getAttribute("href")).toBe("tel:+919880144556");
    await set({ extra: true });
    await tick();
    expect($("n").textContent).toBe("9880144556");
    await set({ phone: B });
    await tick();
    expect($("n").textContent).toBe("96•••••661");
  });
  it("not theirs: says so, shows nothing", async () => {
    answer = () => ({ ok: false, reason: "not_yours" });
    $("n").click();
    await tick();
    expect($("n").textContent).toBe("98•••••556");
    expect(document.querySelector(".nh-toast")?.textContent).toMatch(/Not your client/);
  });
  it("an unassigned lead: offers to take it, then shows", async () => {
    answer = (n, o) => (o.action === "claim" ? { ok: true, phone: REAL[n] } : { ok: false, reason: "claim" });
    vi.spyOn(window, "confirm").mockReturnValue(true);
    $("n").click();
    await tick();
    expect(asks.map((a) => a[1])).toEqual([{ kind: "show" }, { action: "claim" }]);
    expect($("n").textContent).toBe("9880144556");
  });
  it("an owner: offers to ask MovEazy to connect, never shows", async () => {
    answer = (n, o) => (o.action === "connect" ? { ok: true } : { ok: false, reason: "owner" });
    vi.spyOn(window, "confirm").mockReturnValue(true);
    $("n").click();
    await tick();
    expect(asks.map((a) => a[1])).toEqual([{ kind: "show" }, { action: "connect" }]);
    expect($("n").textContent).toBe("98•••••556");
    expect(document.querySelector(".nh-toast")?.textContent).toMatch(/MovEazy will call you both/);
  });
  it("inside a button, the button does its job", () => {
    $("inrow").click();
    expect(asks).toEqual([["row"]]);
    expect($("inrow").textContent).toBe("98•••••556");
  });
  it("Call asks first, then dials the real number", async () => {
    expect([$("call").getAttribute("href"), $("wa").getAttribute("href")]).toEqual(["#call", "#whatsapp"]);
    $("call").click();
    await tick();
    expect(asks).toEqual([[A, { kind: "call" }]]);
    expect($("call").getAttribute("href")).toBe("tel:+919880144556");
  });
  it("WhatsApp from code (window.open) goes to the real number", async () => {
    const tab = { location: { href: "" }, close: vi.fn() };
    const realOpen = vi.fn(() => tab);
    stop();
    window.open = realOpen;
    stop = startNumberGuard(async (n) => ({ ok: true, phone: REAL[n] }));
    window.open(`https://wa.me/91${A}?text=hi`, "_blank", "noopener");
    await tick();
    expect(realOpen).toHaveBeenCalledWith("about:blank", "_blank");
    expect(tab.location.href).toBe("https://wa.me/919880144556?text=hi");
    window.open("https://example.com/x");
    expect(realOpen).toHaveBeenLastCalledWith("https://example.com/x", undefined, undefined);
  });
  it("opening a saved number's box asks, then holds the real number", async () => {
    $("ctl").focus();
    await tick();
    expect(asks).toEqual([[A, { kind: "show" }]]);
    expect($("ctl").value).toBe("9880144556");
    expect($("ctl").hasAttribute("data-nh-in")).toBe(false);
  });
  it("requestNumber asks like a tap", async () => {
    expect(await requestNumber(A, "call")).toBe("9880144556");
  });
  it("stopping leaves numbers hidden", () => {
    stop();
    expect($("n").textContent).toBe("98•••••556");
    expect(numbersHidden()).toBe(false);
  });
});
