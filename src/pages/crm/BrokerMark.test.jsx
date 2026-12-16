// @vitest-environment jsdom
/**
 * The Broker badge and the lead record's Mark as broker / Undo: the badge shows
 * only for broker numbers; marking asks for the city (the lead's prefilled) and
 * saves it; a held number offers the WhatsApp invite; an existing partner gets
 * no Mark button; people who can't edit clients see no buttons.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const mark = vi.fn();
const unmark = vi.fn();
let phones = [];
const setData = vi.fn();
vi.mock("../../lib/crmBrokerMark", async (orig) => ({
  ...(await orig()),
  markBroker: (...a) => mark(...a),
  unmarkBroker: (...a) => unmark(...a),
  fetchBrokerPhones: async () => phones,
}));
vi.mock("./CrmShell", () => ({ useCrm: () => ({ brokerPhones: phones, setData }) }));
const { BrokerMarkPanel, BrokerTag } = await import("./BrokerMark");

let root, host;
afterEach(() => { act(() => root?.unmount()); host?.remove(); mark.mockReset(); unmark.mockReset(); phones = []; });
async function render(el) {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root.render(el));
  return host;
}
const button = (el, re) => [...el.querySelectorAll("button")].find((b) => re.test(b.textContent));
const writer = { has: () => true };
const reader = { has: () => false };
const lead = { id: "c1", name: "Ravi Kumar", phone: "98450 12345", city: "Pune" };

describe("BrokerTag", () => {
  it("shows for a broker number only", async () => {
    phones = [{ phone: "9845012345", partner_status: "approved" }];
    let el = await render(<BrokerTag phone="+919845012345" />);
    expect(el.textContent).toBe("Broker");
    act(() => root.unmount()); host.remove();
    el = await render(<BrokerTag phone="9800000000" />);
    expect(el.textContent).toBe("");
  });
});

describe("BrokerMarkPanel", () => {
  it("marks with the city picked, the lead's city first, then offers the WhatsApp invite", async () => {
    mark.mockResolvedValue({ state: "waiting", already: false, city: "Mumbai" });
    const toast = vi.fn();
    const el = await render(<BrokerMarkPanel client={lead} access={writer} onToast={toast} />);
    await act(async () => button(el, /Mark as broker/).click());
    const select = el.querySelector("select");
    expect(select.value).toBe("Pune");
    await act(async () => {
      select.value = "Mumbai";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await act(async () => button(el, /^Save$/).click());
    expect(mark).toHaveBeenCalledWith("c1", "Mumbai");
    expect(toast.mock.calls[0][0]).toMatch(/joins as a partner in Mumbai/);
    const wa = [...el.querySelectorAll("a")].find((a) => /Partners app link/.test(a.textContent));
    expect(wa.href).toMatch(/^https:\/\/wa\.me\/919845012345\?text=Hi%20Ravi/);
  });

  it("an existing partner: no Mark, no Undo, just where they stand", async () => {
    phones = [{ phone: "9845012345", partner_status: "pending", in_directory: false, marked: false }];
    const el = await render(<BrokerMarkPanel client={lead} access={writer} />);
    expect(el.textContent).toMatch(/MovEazy Partner · pending approval/);
    expect(button(el, /Mark as broker/)).toBeUndefined();
    expect(button(el, /Undo/)).toBeUndefined();
  });

  it("a marked lead can be undone", async () => {
    phones = [{ phone: "9845012345", partner_status: "approved", in_directory: true, marked: true, marked_city: "Pune" }];
    unmark.mockResolvedValue({ partner_removed: true });
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const toast = vi.fn();
    const el = await render(<BrokerMarkPanel client={lead} access={writer} onToast={toast} />);
    await act(async () => button(el, /Undo/).click());
    expect(unmark).toHaveBeenCalledWith("c1");
    expect(toast.mock.calls[0][0]).toMatch(/removed from MovEazy Partners/);
  });

  it("someone who can't edit clients sees no buttons, and nothing at all for a non-broker", async () => {
    let el = await render(<BrokerMarkPanel client={lead} access={reader} />);
    expect(el.textContent).toBe("");
    act(() => root.unmount()); host.remove();
    phones = [{ phone: "9845012345", partner_status: null, in_directory: false, marked: true, marked_city: "Pune" }];
    el = await render(<BrokerMarkPanel client={lead} access={reader} />);
    expect(button(el, /Undo|Mark/)).toBeUndefined();
    expect(el.textContent).toMatch(/Marked broker/);
  });

  it("a lead with no number can't be marked", async () => {
    const el = await render(<BrokerMarkPanel client={{ ...lead, phone: "" }} access={writer} />);
    expect(el.textContent).toBe("");
  });
});
