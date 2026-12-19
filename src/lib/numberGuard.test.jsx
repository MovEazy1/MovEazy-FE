// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { linkNumber, maskText, numbersHidden, safeText, startNumberGuard } from "./numberGuard";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const masked = (t) => maskText(t).text;

describe("finding numbers", () => {
  it("masks mobiles however they are written", () => {
    for (const n of ["9880144556", "98801 44556", "+91 98801 44556", "+91-98801-44556", "919880144556", "09880144556", "988-014-4556", "9880 144 556"])
      expect(masked(`Call ${n} now`)).toBe("Call 98•••••556 now");
    expect(masked("9880144556, 9777777771")).toBe("98•••••556, 97•••••771");
    expect(masked("tel:+919880144556 · opens")).toBe("tel:98•••••556 · opens");
  });
  it("leaves everything else alone", () => {
    for (const t of ["₹60,000", "60000-80000", "₹60000 - 80000", "BLR-HSR-00142", "2026-12-19", "560102", "4123456789", "98801445567", "a3f9-9880144556-x",
      "8-10 am 2026", "MZ-9880144556", "Rs 9880144", "aaaaaaaa-0000-0000-0000-987654321012"]) expect(masked(t)).toBe(t);
  });
  it("reads Call and WhatsApp links, not share links", () => {
    expect(linkNumber("tel:+919880144556")).toEqual({ kind: "call_number", phone: "9880144556" });
    expect(linkNumber("https://wa.me/919880144556?text=hi")).toEqual({ kind: "whatsapp_number", phone: "9880144556" });
    expect(linkNumber("https://wa.me/?text=hi%209880144556")).toBe(null);
    expect(linkNumber("/crm/clients")).toBe(null);
  });
});

describe("on the page", () => {
  let box, root, seen, stop;
  const set = (p) => act(async () => { window.dispatchEvent(new CustomEvent("set", { detail: p })); });
  function Page() {
    const [s, setS] = useState({ phone: "9880144556", name: "Asha", extra: false });
    useEffect(() => {
      const on = (e) => setS((x) => ({ ...x, ...e.detail }));
      window.addEventListener("set", on);
      return () => window.removeEventListener("set", on);
    }, []);
    return (
      <div>
        <span id="n">{s.phone}</span>
        <p id="mix">{s.name} · {s.phone}</p>
        <button id="row" onClick={() => seen.push(["row"])}><b id="inrow">{s.phone}</b></button>
        <a id="call" href={`tel:+91${s.phone}`}>Call</a>
        <a id="wa" href={`https://wa.me/91${s.phone}?text=hi`}>{s.phone}</a>
        <input id="saved" defaultValue={s.phone} />
        <input id="ctl" value={s.phone} onChange={(e) => setS((x) => ({ ...x, phone: e.target.value }))} />
        <textarea id="note" defaultValue={`ring ${s.phone}`} />
        <select id="sel"><option value="1">{s.name} {s.phone}</option></select>
        <span id="title" title={`Number ${s.phone}`}>t</span>
        {s.extra && <em id="late">{"+91 97777 77771"}</em>}
      </div>
    );
  }
  const $ = (id) => document.getElementById(id);
  const tick = () => act(async () => { await Promise.resolve(); });
  beforeEach(async () => {
    seen = [];
    box = document.body.appendChild(document.createElement("div"));
    root = createRoot(box);
    await act(async () => root.render(<Page />));
    stop = startNumberGuard((kind, phone) => seen.push([kind, phone]));
  });
  afterEach(async () => { stop(); await act(async () => root.unmount()); box.remove(); vi.useRealTimers(); });

  it("hides every number at once, wherever it is", () => {
    expect($("n").textContent).toBe("98•••••556");
    expect($("mix").textContent).toBe("Asha · 98•••••556");
    expect($("inrow").textContent).toBe("98•••••556");
    expect($("sel").textContent).toContain("98•••••556");
    expect($("title").getAttribute("title")).toBe("Number 98•••••556");
    expect(box.innerHTML.replace(/value="[^"]*"/g, "").replace(/<textarea.*<\/textarea>/, "")).not.toContain("9880144556");
    expect($("saved").hasAttribute("data-nh-in") && $("ctl").hasAttribute("data-nh-in")).toBe(true);
    expect($("saved").value).toBe("9880144556");        // what a save would send is untouched
    expect($("note").value).toBe("ring 9880144556");
    expect(seen).toEqual([]);
    expect(numbersHidden() && safeText("9880144556")).toBe("98•••••556");
  });
  it("hides what appears or changes later", async () => {
    await set({ extra: true, phone: "9666666661" });
    await tick();
    expect($("late").textContent).toBe("97•••••771");
    expect($("n").textContent).toBe("96•••••661");
    expect($("call").getAttribute("href")).toBe("#call");
    await set({ phone: "no number" });
    await tick();
    expect($("n").textContent).toBe("no number");
    expect($("n").hasAttribute("data-nh")).toBe(false);
  });
  it("a tap shows that number everywhere, once, and logs it; React carries on", async () => {
    $("n").click();
    expect(seen).toEqual([["show_number", "9880144556"]]);
    expect($("n").textContent).toBe("9880144556");
    expect($("mix").textContent).toBe("Asha · 9880144556");
    await tick();
    expect($("n").textContent).toBe("9880144556");
    await set({ phone: "9666666661" });
    await tick();
    expect($("n").textContent).toBe("96•••••661");
  });
  it("inside a button, the button does its job", () => {
    $("inrow").click();
    expect(seen).toEqual([["row"]]);
    expect($("inrow").textContent).toBe("98•••••556");
  });
  it("Call and WhatsApp go to the real number, are logged, and hide again", async () => {
    vi.useFakeTimers();
    expect([$("call").getAttribute("href"), $("wa").getAttribute("href")]).toEqual(["#call", "#whatsapp"]);
    let went = "";
    const spy = (e) => { went = e.target.closest("a").getAttribute("href"); e.preventDefault(); };
    document.addEventListener("click", spy);
    $("call").click();
    expect(went).toBe("tel:+919880144556");
    $("wa").click();
    expect(went).toBe("https://wa.me/919880144556?text=hi");
    document.removeEventListener("click", spy);
    expect(seen).toEqual([["call_number", "9880144556"], ["whatsapp_number", "9880144556"]]);
    vi.advanceTimersByTime(500);
    expect([$("call").getAttribute("href"), $("wa").getAttribute("href")]).toEqual(["#call", "#whatsapp"]);
  });
  it("opening a saved number's box shows it and logs it; typing is never hidden", async () => {
    $("ctl").focus();
    expect(seen).toEqual([["show_number", "9880144556"]]);
    expect($("ctl").hasAttribute("data-nh-in")).toBe(false);
    const el = $("ctl");
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, "9555555551");
      el.dispatchEvent(new Event("input", { bubbles: true }));
    });
    el.blur();
    await tick();
    expect(el.hasAttribute("data-nh-in")).toBe(false);
    expect(el.value).toBe("9555555551");
  });
  it("stopping puts everything back", () => {
    stop();
    expect($("n").textContent).toBe("9880144556");
    expect($("call").getAttribute("href")).toBe("tel:+919880144556");
    expect(numbersHidden()).toBe(false);
  });
});
