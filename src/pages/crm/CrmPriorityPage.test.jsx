// @vitest-environment jsdom
/** The sheet's budget filter (25k+…) works with the flat type, and the Budget header sorts. */
import { expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const at = (d) => new Date(Date.now() - d * 864e5).toISOString();
const PEOPLE = [["Asha", 18000, "1 BHK"], ["Bela", 45000, "2 BHK"], ["Chitra", null, "1 BHK"], ["Dev", 30000, "1 BHK"]];
const crm = {
  clients: PEOPLE.map(([name], i) => ({ id: name, name, phone: `98765432${i}0`, status: "fresh", city: "Bengaluru", created_at: at(i) })),
  requirements: PEOPLE.map(([name, max, type]) => ({ client_id: name, budget_max: max, flat_types: [type], localities: ["HSR"] })),
  priority: PEOPLE.map(([name]) => ({ client_id: name, active_from: at(9) })),
  inventory: [], shortlists: [], touches: [], ownAnswers: [], interest: [],
  access: { role: "super_admin", email: "head@x", has: () => true }, user: { name: "Head" }, phone: false, setData: () => {}, patchClient: () => {},
};
vi.mock("../../lib/supabase", () => ({ isSupabaseConfigured: false, supabase: null }));
vi.mock("./CrmShell", () => ({ useCrm: () => crm }));
const { default: CrmPriorityPage } = await import("./CrmPriorityPage");

const names = () => [...document.querySelectorAll('[aria-label^="Name: "]')].map((el) => el.getAttribute("aria-label").slice(6));
const click = (el) => act(async () => { el.click(); });
const chip = (label) => [...document.querySelectorAll(".ps-filters button")].find((b) => b.textContent.startsWith(label));
const option = (label) => [...document.querySelectorAll(".ps-opt")].find((l) => l.children[1].textContent === label).querySelector("input");

it("filters by budget with the flat type, and sorts by budget from the header", async () => {
  const root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () => root.render(<MemoryRouter><CrmPriorityPage /></MemoryRouter>));
  expect(names()).toEqual(["Asha", "Bela", "Chitra", "Dev"]);
  const header = [...document.querySelectorAll("th button")].find((b) => b.textContent.startsWith("Budget"));
  await click(header);
  expect(names()).toEqual(["Bela", "Dev", "Asha", "Chitra"]);
  await click(header);
  expect(names()).toEqual(["Asha", "Dev", "Bela", "Chitra"]);
  await click(header);
  expect(names()).toEqual(["Asha", "Bela", "Chitra", "Dev"]);

  await click(chip("Budget"));
  await click(option("25k+"));
  expect(names()).toEqual(["Bela", "Dev"]);
  expect(chip("Budget").textContent).toContain("25k+");
  await click(option("40k+"));
  expect(names()).toEqual(["Bela"]);
  await click(option("25k+"));
  await click(chip("Flat type"));
  await click(option("1 BHK"));
  expect(names()).toEqual(["Dev"]);
  await act(async () => root.unmount());
});
