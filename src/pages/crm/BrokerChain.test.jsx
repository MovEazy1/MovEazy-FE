// @vitest-environment jsdom
/**
 * The broker chain where the team meets it: picking brokers on the property form
 * (usual split, own percentages, the point of contact following Broker 1), the
 * reminder on an edit, closing a deal with the flat's brokers, and a calling
 * executive closing without seeing any.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, useState } from "react";
import { createRoot } from "react-dom/client";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const RAVI = { id: "b1", name: "Ravi", phone: "9800000001", agency: "" };
const MEENA = { id: "b2", name: "Meena", phone: "9800000002", agency: "" };
const NOPHONE = { id: "b3", name: "Kiran", phone: "", agency: "" };
let role = "crm_manager";
const flatChain = vi.fn();
vi.mock("../../lib/crmPropertyInternal", async (orig) => ({
  ...(await orig()),
  fetchBrokers: async () => [RAVI, MEENA, NOPHONE],
  setBrokerPhone: async (id, phone) => ({ ...NOPHONE, phone }),
}));
vi.mock("../../lib/brokerChain", async (orig) => ({
  ...(await orig()),
  findFlatId: async (t) => (t === "MZ-AAAAAA" ? t : ""),
  fetchFlatChain: (...a) => flatChain(...a),
}));
vi.mock("./CrmShell", () => ({ useCrm: () => ({ access: { role, email: "asha@m" } }) }));
const { InternalDetails } = await import("./CrmPropertyInternalFields");
const { ClosePrompt } = await import("./MarkClosed");
const { BrokerChainButton } = await import("./BrokerChain");
const { NEW_INTERNAL, missingSource } = await import("../../lib/crmPropertyInternal");

let root, host, now;
afterEach(() => { act(() => root?.unmount()); host?.remove(); role = "crm_manager"; flatChain.mockReset(); vi.useRealTimers(); });
async function render(el) {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root.render(el));
  return host;
}
const button = (re) => [...host.querySelectorAll("button")].find((b) => re.test(b.textContent));
const field = (label) => host.querySelector(`[aria-label="${label}"]`);
const type = (el, value) => act(async () => {
  const proto = el.tagName === "SELECT" ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value").set.call(el, value);
  el.dispatchEvent(new Event(el.tagName === "SELECT" ? "change" : "input", { bubbles: true }));
});
const click = (re) => act(async () => button(re).click());

function Panel({ start = NEW_INTERNAL, isEdit = false }) {
  const [v, setV] = useState(start);
  now = v;
  return <InternalDetails value={v} onChange={setV} missing={missingSource(v)} isEdit={isEdit} />;
}

describe("the property form", () => {
  it("builds a chain, splits it the usual way, and rings Broker 1", async () => {
    await render(<Panel />);
    await type(field("Broker 1"), "b1");
    expect(now).toMatchObject({ poc_name: "Ravi", poc_phone: "9800000001" });
    expect(now.chain.map((b) => b.pct)).toEqual([50]);
    await click(/Add Broker 2/);
    expect(missingSource(now)).toEqual(["Broker 2"]);
    await type(field("Broker 2"), "b2");
    expect(now.chain.map((b) => [b.name, b.pct])).toEqual([["Ravi", 30], ["Meena", 40]]);
    expect(host.textContent).toContain("MovEazy earns 30%");
    await type(field("Broker 1 share %"), "35");
    expect(host.textContent).toContain("MovEazy earns 25%");
    await click(/Usual split/);
    expect(now.chain.map((b) => b.pct)).toEqual([30, 40]);
    // The other way round: the place keeps its share, and the contact follows.
    await click(/↑/);
    expect(now.chain.map((b) => [b.name, b.pct])).toEqual([["Meena", 30], ["Ravi", 40]]);
    expect(now.poc_name).toBe("Meena");
    expect(missingSource(now)).toEqual([]);
  });

  it("leaves a point of contact somebody typed", async () => {
    await render(<Panel start={{ ...NEW_INTERNAL, poc_name: "Caretaker", poc_phone: "9811111111" }} />);
    await type(field("Broker 1"), "b1");
    expect(now.poc_name).toBe("Caretaker");
  });

  it("asks for a saved broker's missing number", async () => {
    await render(<Panel />);
    await type(field("Broker 1"), "b3");
    expect(missingSource(now)).toEqual(["Broker 1's mobile"]);
    await type(field("Kiran's mobile"), "9800000003");
    await click(/Save number/);
    expect(missingSource(now)).toEqual([]);
  });

  it("reminds on an edit, and never offers to change brokers it couldn't load", async () => {
    await render(<Panel start={{ ...NEW_INTERNAL }} isEdit />);
    expect(host.textContent).toContain("Still missing: Broker 1. You can save without it.");
    act(() => root.unmount()); host.remove();
    await render(<Panel start={{ ...NEW_INTERNAL, chain: null }} isEdit />);
    expect(field("Broker 1")).toBeNull();
  });
});

describe("closing a deal", () => {
  const flatId = () => host.querySelector('input[placeholder="BLR-HSR-00142"]');
  const total = () => host.querySelector('input[placeholder="40000"]');
  const settle = () => act(async () => { await vi.advanceTimersByTimeAsync(400); });

  it("splits the total with the flat's brokers, and lets the split change", async () => {
    vi.useFakeTimers();
    flatChain.mockResolvedValue([{ broker_id: "b1", ...RAVI, pct: 30 }, { broker_id: "b2", ...MEENA, pct: 40 }]);
    const done = vi.fn();
    await render(<ClosePrompt status="closed_by_us" reasons={[]} onCancel={() => {}} onConfirm={done} />);
    await type(total(), "40000");
    await type(flatId(), "MZ-AAAAAA");
    await settle();
    for (const t of ["₹12,000", "₹16,000", "MovEazy earns 30% · ₹12,000"]) expect(host.textContent).toContain(t);
    await type(field("Broker 2 share %"), "90");
    expect(button(/Confirm/).disabled).toBe(true);
    await type(field("Broker 2 share %"), "50");
    await click(/Confirm/);
    expect(done.mock.calls[0][0]).toMatchObject({ propertyId: "MZ-AAAAAA", total: 40000 });
    expect(done.mock.calls[0][0].shares.map((b) => [b.broker_id, Number(b.pct)])).toEqual([["b1", 30], ["b2", 50]]);
  });

  it("says when there is no such flat, and leaves the split to the database", async () => {
    vi.useFakeTimers();
    const done = vi.fn();
    await render(<ClosePrompt status="closed_by_us" reasons={[]} onCancel={() => {}} onConfirm={done} />);
    await type(flatId(), "MZ-NOSUCH");
    await settle();
    expect(host.textContent).toContain("No flat with this code yet.");
    await click(/Confirm/);
    expect(done.mock.calls[0][0].shares).toBeNull();
  });

  it("never shows a calling executive the brokers", async () => {
    vi.useFakeTimers();
    role = "calling_executive";
    await render(<ClosePrompt status="closed_by_us" reasons={[]} onCancel={() => {}} onConfirm={() => {}} />);
    await type(flatId(), "MZ-AAAAAA");
    await settle();
    expect(flatChain).not.toHaveBeenCalled();
    expect(host.textContent).not.toContain("Who earns what");
  });
});

describe("a flat's broker button", () => {
  it("opens everyone from us to the owner", async () => {
    const chain = [{ broker_id: "b1", ...RAVI, pct: 30 }, { broker_id: "b2", ...MEENA, pct: 40 }];
    await render(<BrokerChainButton chain={chain} listing={{ property_id: "MZ-1", area: "HSR", rent: 30000 }} />);
    await click(/Broker: Ravi \+1/);
    expect(host.textContent).toContain("Broker 2 · Broker 1's contact · in touch with the owner");
    expect(host.querySelectorAll('a[href^="tel:"]').length).toBe(2);
  });
});
