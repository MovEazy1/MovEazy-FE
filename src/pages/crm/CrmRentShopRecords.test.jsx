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
  ...(await real()), crmRentList: async () => [], crmRentVendors: async () => [{ id: "v1", name: "HSR Deeds" }], crmRentShopRecords: (...a) => flats(...a), crmRentVersions: (...a) => versions(...a),
}));
const { default: Page } = await import("./CrmRentAgreementsPage");

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root, box;
const show = async () => { box = document.body.appendChild(document.createElement("div")); root = createRoot(box); await act(async () => root.render(<Page />)); };
const tap = (label) => act(async () => [...box.querySelectorAll("span,button")].find((x) => x.textContent.startsWith(label)).click());

describe("CRM shop records", () => {
  beforeEach(() => {
    flats.mockResolvedValue({ total: 1, rows: [{ id: "a", city: "Bengaluru", address: "14, HSR", flat_type: "1 BHK", rent: 21000, deposit: 1, status: "completed", version: 2,
      renewal_date: "2027-07-12", shop: "HSR Deeds", parties: [{ role: "owner", name: "Nanda", mobile: "9800000022" }, { role: "broker", name: "Raj" }] }] });
    versions.mockResolvedValue([{ version: 1, saved_at: "2026-12-27", snapshot: { rent: 19950, details: { address: "14, HSR" }, parties: [{ role: "owner", name: "Old Owner" }] } }]);
  });
  afterEach(() => { act(() => root.unmount()); box.remove(); vi.clearAllMocks(); });

  it("isn't there for other staff", async () => {
    email = "ops@x.in";
    await show();
    expect(box.textContent).toContain("Requests");
    expect(box.textContent).not.toContain("Shop records");
    expect(flats).not.toHaveBeenCalled();
  });
  it("shows the super admin which shop made it, its people, renewal and older versions", async () => {
    email = "boss@x.in";
    await show();
    await tap("Shop records");
    expect(flats).toHaveBeenCalledWith(null, "", "", 50, 0);
    expect(box.querySelector('a[href*="map"]')).toBeNull();
    expect(box.textContent).toMatch(/1 agreement.*14, HSR.*Made by HSR Deeds.*₹21,000.*renews.*Nanda · 9800000022.*Raj/s);
    await tap("Older versions (1)");
    expect(box.textContent).toMatch(/Version 1.*₹19,950.*Old Owner/s);
  });
});
