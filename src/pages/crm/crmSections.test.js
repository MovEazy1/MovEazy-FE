import { describe, expect, it } from "vitest";
import { EXEC_PHONE_TABS, HEAD_PHONE_TABS, PHONE_TABS, RAIL, execMayOpen, headMayOpen, sectionAllowed, sectionFor } from "./crmSections";
import { SCOPES, scopesForRole } from "../../lib/adminScopes";

describe("CRM sections", () => {
  it("names the screen a path is on, longest match first", () => {
    expect(sectionFor("/crm/partner-usage/abc")?.label).toBe("Partner usage");
    expect(sectionFor("/crm/partner-payments")?.label).toBe("Partner payments");
    expect(sectionFor("/crm/payments")?.label).toBe("Payments");
    expect(sectionFor("/crm/properties/new")?.label).toBe("New property");
    expect(sectionFor("/crm/properties/MZ-1/edit")?.label).toBe("Properties");
    expect(sectionFor("/crm/buildings/x")?.label).toBe("Building");
    expect(sectionFor("/crm/nowhere")).toBe(null);
  });
  it("keeps the bottom bar to five, Home first, each a real screen", () => {
    expect(PHONE_TABS.map((t) => t.label)).toEqual(["Home", "Payments", "Alerts", "Partners", "Clients"]);
    for (const t of PHONE_TABS) expect(sectionFor(t.to)).not.toBe(null);
  });
  it("gives every rail section an icon and a group for Home's grid", () => {
    for (const r of RAIL) { expect(r.icon).toBeTruthy(); expect(r.group).toBeTruthy(); }
  });
  it("gives a City Inventory Head only their tabs", () => {
    const scopes = scopesForRole("city_inventory_head");
    const head = { role: "city_inventory_head", has: (x) => scopes.includes(x) };
    const shown = RAIL.filter((s) => sectionAllowed(s, head)).map((s) => s.to);
    expect(shown).toEqual(expect.arrayContaining(["/crm/priority", "/crm/properties", "/crm/brokers", "/crm/inventory-requests", "/crm/steal-deals", "/crm/deals", "/crm/settings"]));
    for (const no of ["/crm/clients", "/crm/follow-ups", "/crm/pipeline", "/crm/team", "/crm/payments", "/crm/staff", "/crm/app-analytics"]) {
      expect(shown).not.toContain(no);
      expect(headMayOpen(no)).toBe(no === "/crm/clients"); // a Priority client's Record opens in Clients
    }
    expect(HEAD_PHONE_TABS.every((t) => headMayOpen(t.to))).toBe(true);
    expect(HEAD_PHONE_TABS.map((t) => t.to)).toContain("/crm/steal-deals");
    expect(sectionFor("/crm/steal-deals")?.label).toBe("Steal Deals");
    expect(headMayOpen("/crm/properties/new")).toBe(true);
    expect(headMayOpen("/crm/properties/MZ-1/edit")).toBe(true);
    expect(scopes).not.toContain(SCOPES.CLIENTS_READ_ALL);
    expect(scopes).not.toContain(SCOPES.CLIENTS_DELETE);
  });
  it("gives a Calling executive their three sections and nothing else", () => {
    const scopes = scopesForRole("calling_executive");
    const exec = { role: "calling_executive", has: (x) => scopes.includes(x) };
    expect(RAIL.filter((s) => sectionAllowed(s, exec)).map((s) => s.to)).toEqual(["/crm/follow-ups", "/crm/priority", "/crm/visits"]);
    expect(EXEC_PHONE_TABS.every((t) => execMayOpen(t.to))).toBe(true);
    for (const no of ["/crm/clients", "/crm/home", "/crm/properties", "/crm/brokers", "/crm/team", "/crm/settings"]) expect(execMayOpen(no)).toBe(false);
    expect(scopes).toEqual([SCOPES.CLIENTS_READ_ASSIGNED, SCOPES.SHEET_WORK]);
    expect(scopesForRole("crm_manager")).not.toContain(SCOPES.SHEET_WORK);
  });
  it("shows staff activity to the super admin only", () => {
    const tab = RAIL.find((s) => s.to === "/crm/staff");
    const mgrScopes = scopesForRole("crm_manager");
    expect(sectionAllowed(tab, { role: "crm_manager", has: (x) => mgrScopes.includes(x) })).toBe(false);
    expect(sectionAllowed(tab, { role: "super_admin", has: () => true })).toBe(true);
  });
});
