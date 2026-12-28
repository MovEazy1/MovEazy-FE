// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";

let email = "";
const flats = vi.fn();
const versions = vi.fn();
vi.mock("../../context/AuthContext", () => ({ useAuth: () => ({ user: { email } }) }));
vi.mock("../../lib/adminAccess", () => ({ isSuperAdminEmail: (e) => e === "boss@x.in" }));
vi.mock("./crmCityFilter", () => ({ useCityFilter: () => ({ all: true, city: "all" }) }));
vi.mock("../../lib/rentAgreements", async (real) => ({
  ...(await real()), crmRentList: async () => [], crmRentFlats: (...a) => flats(...a), crmRentVersions: (...a) => versions(...a),
}));
const { default: Page } = await import("./CrmRentAgreementsPage");

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root, box;
const show = async () => { box = document.body.appendChild(document.createElement("div")); root = createRoot(box); await act(async () => root.render(<Page />)); };
const tap = (label) => act(async () => [...box.querySelectorAll("span,button")].find((x) => x.textContent.startsWith(label)).click());

describe("CRM flats database", () => {
  beforeEach(() => {
    flats.mockResolvedValue({ total: 1, rows: [{ id: "a", city: "Bengaluru", address: "14, HSR", flat_type: "1 BHK", rent: 21000, deposit: 1, status: "completed", version: 2,
      map_url: "https://maps.app.goo.gl/x", map_pinned: true, shop: "HSR Deeds", parties: [{ role: "owner", name: "Nanda", mobile: "9800000022" }, { role: "broker", name: "Raj" }] }] });
    versions.mockResolvedValue([{ version: 1, saved_at: "2026-12-27", snapshot: { rent: 19950, details: { address: "14, HSR" }, parties: [{ role: "owner", name: "Old Owner" }] } }]);
  });
  afterEach(() => { act(() => root.unmount()); box.remove(); vi.clearAllMocks(); });

  it("isn't there for other staff", async () => {
    email = "ops@x.in";
    await show();
    expect(box.textContent).toContain("Requests");
    expect(box.textContent).not.toContain("Flats database");
    expect(flats).not.toHaveBeenCalled();
  });
  it("shows the super admin each flat, its people, map link and older versions", async () => {
    email = "boss@x.in";
    await show();
    await tap("Flats database");
    expect(flats).toHaveBeenCalledWith(null, "", 50, 0);
    expect(box.textContent).toMatch(/1 flat.*14, HSR.*₹21,000.*Nanda · 9800000022.*Raj/s);
    expect(box.querySelector('a[href="https://maps.app.goo.gl/x"]').textContent).toContain("Exact pin");
    await tap("Older versions (1)");
    expect(box.textContent).toMatch(/Version 1.*₹19,950.*Old Owner/s);
  });
});
