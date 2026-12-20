// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const flat = (id, status = "published") => ({ property_id: id, title: `Flat ${id}`, area: "HSR", flat_type: "2 BHK", kind: "2bhk", rent: 30000, status, added_by: "asha@moveazy.co.in" });
const api = vi.hoisted(() => ({ fetchCrmDeals: vi.fn(), addStealDeal: vi.fn(), removeStealDeals: vi.fn(), setStealDeals: vi.fn() }));
const crm = vi.hoisted(() => ({ value: null }));
vi.mock("../../lib/deals", async (orig) => ({ ...(await orig()), ...api, fetchDealStats: async () => ({ periods: [], flats: [] }) }));
vi.mock("../../lib/crmPayments", () => ({ fetchNotifications: async () => [], markNotificationRead: async () => {} }));
vi.mock("./CrmShell", () => ({ useCrm: () => crm.value }));
const { CrmStealDealsPage } = await import("./CrmDealsPage");

const MON = "2026-12-21";
const week = (steal, more = {}) => ({ week_start: MON, this_monday: MON, steal, weeks: [], days: [], ...more });
let box; let root;
const button = (text) => [...box.querySelectorAll("button")].find((b) => b.textContent.includes(text) || b.getAttribute("aria-label") === text);
const click = (text) => act(async () => { button(text).click(); });
const show = () => act(async () => { root.render(<MemoryRouter><CrmStealDealsPage /></MemoryRouter>); });

describe("CRM → Steal Deals", () => {
  beforeEach(() => {
    crm.value = {
      inventory: [{ ...flat("A"), city: "Bengaluru" }, { ...flat("NEW"), city: "Bengaluru" }, { ...flat("MUM"), city: "Mumbai" }],
      access: { isStaff: true, role: "city_inventory_head", has: () => true }, city: "Bengaluru", cityState: { cities: ["Bengaluru"] },
    };
    box = document.body.appendChild(document.createElement("div"));
    root = createRoot(box);
    Object.values(api).forEach((f) => f.mockReset());
  });
  afterEach(() => { act(() => root.unmount()); box.remove(); });

  it("lists the week's flats, a rented one marked, and adds / takes out only the one tapped", async () => {
    api.fetchCrmDeals.mockResolvedValue(week([flat("A"), flat("GONE", "rented")]));
    api.addStealDeal.mockResolvedValue(week([flat("A"), flat("GONE", "rented"), flat("NEW")]));
    api.removeStealDeals.mockResolvedValue(week([flat("GONE", "rented")]));
    await show();
    expect(box.textContent).toContain("Flat A");
    expect(box.textContent).toContain("RENTED");
    expect(box.textContent).toContain("Added by asha@moveazy.co.in");
    await click("Add a flat");
    expect(box.textContent).not.toContain("Flat MUM");
    await click("Flat NEW");
    expect(api.addStealDeal).toHaveBeenCalledWith(MON, "NEW");
    await click("Remove");
    expect(api.removeStealDeals).toHaveBeenCalledWith(MON, ["A"], "Bengaluru");
    expect(api.setStealDeals).not.toHaveBeenCalled();
  });

  it("on a new empty week says what customers still see, and copies the live ones over", async () => {
    api.fetchCrmDeals.mockImplementation(async (wk) => (wk === "2026-12-14"
      ? week([flat("A"), flat("GONE", "rented")], { week_start: wk }) : week([], { weeks: [{ week_start: "2026-12-14", n: 2 }] })));
    api.setStealDeals.mockResolvedValue(week([flat("A")]));
    await show();
    expect(box.textContent).toContain("Customers still see the 2 flats from 14–20 Dec");
    await click("Copy the live ones");
    expect(api.setStealDeals).toHaveBeenCalledWith(MON, ["A"], "Bengaluru");
    expect(box.textContent).toContain("Flat A");
  });
});
