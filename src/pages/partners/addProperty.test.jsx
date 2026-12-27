// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ create: vi.fn(async () => "MZ-NEW001"), update: vi.fn(async () => {}), listing: null }));
vi.mock("./PartnerApp", () => ({ usePartner: () => ({ groups: [], reloadInventory: async () => {}, me: { city: "Bengaluru", partner: {} } }) }));
vi.mock("../../context/AuthContext", () => ({ useAuth: () => ({ user: { id: "u1" } }) }));
vi.mock("./useLocalities", () => ({ usePartnerCities: () => ["Bengaluru"] }));
vi.mock("../../lib/areas", async (orig) => ({ ...(await orig()), useAreas: () => ({ names: ["Harlur Road", "HSR"], chips: ["Harlur Road"], loaded: true }) }));
vi.mock("../../components/ListingMapPicker", () => ({ default: () => null }));
vi.mock("../../lib/geocode", () => ({ geocodePlace: async () => ({ ok: true, lat: 12.9, lng: 77.6 }) }));
vi.mock("../../lib/partnerTenants", () => ({ freeLeadsTopup: async () => 0 }));
vi.mock("../../lib/partnerPool", async (orig) => ({ ...(await orig()), fetchUploadProgress: async () => null }));
vi.mock("../../lib/supabase", () => ({
  isSupabaseConfigured: true,
  supabase: { rpc: async () => ({ data: null }), from: () => ({ select: () => ({ eq: async () => ({ data: [] }) }) }) },
}));
vi.mock("../../lib/partners", async (orig) => ({
  ...(await orig()), createPartnerListing: h.create, updatePartnerListing: h.update, fetchListingForEdit: async () => h.listing,
  saveSharing: async () => {}, saveOwnContacts: async () => {},
}));
const { default: AddProperty, EditProperty } = await import("./AddProperty");

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root;
beforeEach(() => { localStorage.clear(); h.create.mockClear(); h.update.mockClear(); window.scrollTo = () => {}; });
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ""; });

async function show(path) {
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () => root.render(
    <MemoryRouter initialEntries={[path]}><Routes>
      <Route path="/add" element={<AddProperty />} /><Route path="/property/:id/edit" element={<EditProperty />} /><Route path="*" element={null} />
    </Routes></MemoryRouter>));
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}
const type = (sel, value) => act(async () => {
  const el = document.querySelector(sel);
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true }));
});
const press = (text) => act(async () => {
  [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === text).click();
  await new Promise((r) => setTimeout(r, 0));
});

describe("the flat's name on the post form", () => {
  it("is asked up front and heads the listing and the WhatsApp message", async () => {
    await show("/add");
    await press("2 BHK");
    await press("Harlur Road");
    await type('[aria-label="Monthly rent in rupees"]', "57000");
    await type("#pf-name", "Purva Skywood");
    await press("Publish");
    expect(h.create.mock.calls[0][0].title).toBe("2 BHK in Purva Skywood");
    const wa = decodeURIComponent(document.querySelector('a[href^="https://wa.me"]').href);
    expect(wa).toContain("2 BHK in Purva Skywood, Harlur Road — ₹57,000/month");
  });
  it("falls back to the type and the area", async () => {
    await show("/add");
    await press("2 BHK");
    await press("Harlur Road");
    await type('[aria-label="Monthly rent in rupees"]', "57000");
    await press("Publish");
    expect(h.create.mock.calls[0][0].title).toBe("2 BHK in Harlur Road");
  });
  it("editing shows the name alone, and the chosen cover first", async () => {
    const u = (n) => `https://x/inventory/MZ-1/${n}.jpg`;
    const cover = `https://x/inventory/MZ-1/cover-17.jpg?${new URLSearchParams({ src: u("b"), cx: "0.5", cy: "0.5", z: "1" })}`;
    h.listing = { property_id: "MZ-1", flat_type: "2 BHK", area: "Harlur Road", city: "Bengaluru", rent: 57000, latitude: 12.9, longitude: 77.6,
      title: "2 BHK in Purva Skywood", images: [u("a"), u("b"), u("c")], cover_image_url: cover };
    await show("/property/MZ-1/edit");
    expect(document.querySelector("#pf-name").value).toBe("Purva Skywood");
    expect(document.querySelector(".ap-thumb img").src).toBe(u("b"));
    await press("Save changes");
    expect(h.update.mock.calls[0][1]).toMatchObject({ title: "2 BHK in Purva Skywood", images: [u("b"), u("a"), u("c")], cover_image_url: cover });
  });
});
