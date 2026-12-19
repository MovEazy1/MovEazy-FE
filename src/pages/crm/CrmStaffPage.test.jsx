// @vitest-environment jsdom
/** Staff activity: everyone's counts and lines, one person at a time, warnings, and Restrict / Reactivate. */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const who = { role: "super_admin" };
const calls = [];
const person = (email, p = {}) => ({ email, role: "crm_manager", cities: [], restricted_at: null, reason: "", opened: 4, numbers: 2, calls: 1, whatsapps: 3, shared: 1, changes: 5, looked: 4, worked: 1, lines: 9, last_at: "2026-12-19T10:00:00Z", warnings: 0, ...p });
let people;
vi.mock("./CrmShell", () => ({ useCrm: () => ({ access: who }) }));
vi.mock("../../lib/inventoryHeads", async (orig) => ({
  ...(await orig()),
  fetchStaffActivity: async (email, from, to) => {
    calls.push(["activity", email, from, to]);
    return [
      { id: 2, at: new Date().toISOString(), actor: "ria@x.in", kind: "show_number", entity: "client", entity_id: "c1", label: "Asha", city: "Bengaluru", detail: { phone: "9880144556", page: "/crm/clients" } },
      { id: 1, at: new Date().toISOString(), actor: "sam@x.in", kind: "record_deleted", entity: "client", entity_id: "c2", label: "Bala", city: "", detail: { table: "crm_clients" } },
    ].filter((r) => !email || r.actor === email);
  },
}));
vi.mock("../../lib/staffWatch", () => ({
  fetchStaffSummary: async () => ({ people, limits: { per_hour: 50, per_day: 100 }, warnings: [{ id: 7, actor: "ria@x.in", kind: "many_hour", day: "2026-12-19", at: "2026-12-19T10:00:00Z", title: "opened 50 records or numbers in one hour" }] }),
  restrictStaff: async (email, reason) => { calls.push(["restrict", email, reason]); people = [person(email, { restricted_at: "2026-12-19T11:00:00Z", reason })]; },
  reactivateStaff: async (email) => { calls.push(["reactivate", email]); },
  warningSeen: async (id) => { calls.push(["seen", id]); },
  saveLimits: async (h, d) => { calls.push(["limits", h, d]); },
}));
const { default: CrmStaffPage } = await import("./CrmStaffPage");

let root, box;
const open = async () => {
  box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
  await act(async () => root.render(<MemoryRouter><CrmStaffPage /></MemoryRouter>));
};
const button = (text) => [...document.querySelectorAll("button")].find((b) => b.textContent.trim().startsWith(text));
const click = (el) => act(async () => { el.click(); });
const type = (el, v) => act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, v); el.dispatchEvent(new Event("input", { bubbles: true })); });
beforeEach(() => { calls.length = 0; who.role = "super_admin"; people = [person("ria@x.in", { warnings: 1 }), person("sam@x.in", { role: "calling_executive" })]; });
afterEach(async () => { await act(async () => root.unmount()); box.remove(); });

it("shows everyone, then one person", async () => {
  await open();
  expect(box.textContent).toContain("opened 50 records or numbers in one hour");
  expect(box.textContent).toContain("Asha");
  expect(box.textContent).toContain("9880144556 · on /crm/clients");
  expect(box.textContent).toContain("Deleted");
  expect(calls[0][1]).toBe("");
  await click(button("sam@x.in"));
  expect(calls.at(-1)[1]).toBe("sam@x.in");
  expect(box.textContent).not.toContain("9880144556");
  await click(button("Yesterday"));
  expect(calls.at(-1)[2] < calls[0][2]).toBe(true);
});
it("restricts after asking, then offers Reactivate", async () => {
  await open();
  await click(button("Restrict"));
  expect(calls.some((c) => c[0] === "restrict")).toBe(false);
  const dialog = document.querySelector('[role="dialog"]');
  await type(dialog.querySelector("input"), "Left");
  await click(button("Restrict access"));
  expect(calls).toContainEqual(["restrict", "ria@x.in", "Left"]);
  expect(document.querySelector('[role="dialog"]')).toBe(null);
  expect(box.textContent).toContain("Restricted since");
  await click(button("Reactivate"));
  expect(calls).toContainEqual(["reactivate", "ria@x.in"]);
});
it("clears a warning and saves the limits", async () => {
  await open();
  await click(button("Seen"));
  expect(calls).toContainEqual(["seen", 7]);
  await type(document.querySelector('[aria-label="Records in an hour"]'), "30");
  await click(button("Save"));
  expect(calls).toContainEqual(["limits", 30, 100]);
});
it("is for the super admin only", async () => {
  who.role = "crm_manager";
  await open();
  expect(box.textContent).toContain("Only the super admin");
  expect(calls).toEqual([]);
});
