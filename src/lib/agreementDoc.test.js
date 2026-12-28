import { afterEach, describe, expect, it, vi } from "vitest";
import { PDFDocument } from "pdf-lib";
import {
  buildAgreement, checkShopForm, copyForm, emptyShopForm, formFromAgreement, fullAddress, inWords, ordinal, pdfName, renewForm, toShopPayload,
} from "./agreementDoc";
import { agreementPdf } from "./agreementPdf";
import { appOrigin, shareUrl, tokenFromHash, waShareAgreement } from "./rentAgreements";

const TOKEN = "0123456789abcdef0123456789abcdef";
const filled = () => {
  const f = emptyShopForm("Bengaluru");
  return {
    ...f, flat_no: "No. 14", floor: "Ground Floor", street: "Temple Street", area: "HSR Layout", pincode: "560102",
    rent: "19950", deposit: "75000", start_date: "2026-08-12", made_on: "2026-07-25",
    owner: { ...f.owner, name: "Test Owner", age: "47", parent: "A Kumar", address: "Magadi Road" },
    tenant: { ...f.tenant, name: "Test Tenant", mobile: "9800000011", aadhaar: "1234 5678 9012" },
  };
};
/** What the database would hand back for a form (rent_json). */
const saved = (f) => {
  const p = toShopPayload(f);
  return {
    id: "a1", source: "shop", status: "completed", city: p.city, rent: Number(p.rent), deposit: Number(p.deposit), start_date: p.start_date,
    duration_months: Number(p.duration_months), renewal_date: "2027-07-12", details: p.details, tenant_aadhaar: "1234 5678 9012", map_url: "https://x", map_pinned: false,
    owner_name: p.owner.name, tenant_name: p.tenant.name,
    parties: [{ role: "owner", ...p.owner }, { role: "tenant", ...p.tenant }],
  };
};
const text = (doc) => buildAgreement(doc).map((b) => (b.runs || [{ t: `${b.name} ${b.role}` }]).map((r) => r.t).join("")).join("\n");

describe("numbers in words", () => {
  it("writes rupees the Indian way", () => {
    expect(inWords(19950)).toBe("Nineteen Thousand Nine Hundred Fifty");
    expect(inWords(75000)).toBe("Seventy-Five Thousand");
    expect(inWords(1050000)).toBe("Ten Lakh Fifty Thousand");
    expect(inWords(12000001)).toBe("One Crore Twenty Lakh One");
  });
  it("orders days", () => expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 31].map(ordinal)).toEqual(["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd", "31st"]));
});

describe("the agreement", () => {
  it("prints the details in the shop's format", () => {
    const t = text(saved(filled()));
    expect(t).toContain("made and executed at Bangalore on 25th Day of July 2026 (25-07-2026)");
    expect(t).toContain("Mr. TEST OWNER, Aged about 47 years, S/o. A Kumar, Residing at Magadi Road.");
    expect(t).toContain("Aadhaar No. 1234 5678 9012.");
    expect(t).toContain("commencing from 12.08.2026");
    expect(t).toContain("Rs.19,950/- (Rupees Nineteen Thousand Nine Hundred Fifty Only) per month. Exclusive of maintenance charges.");
    expect(t).toContain("14. PAINTING CHARGES:");
    expect(t).toContain("No. 14, Ground Floor, Temple Street, HSR Layout, Bangalore-560102");
    expect(t).not.toMatch(/undefined|null|NaN|\bTenants\b|WTNESSES/);
  });
  it("leaves out and renumbers clauses that don't apply", () => {
    const t = text(saved({ ...filled(), deposit: "", repaint_months: "0", increment_pct: "0" }));
    expect(t).not.toMatch(/DEPOSIT:|PAINTING CHARGES|enhancement/);
    expect(t).toContain("7. LIABLE FOR DAMAGES:");
  });
  it("says her for a woman", () => {
    const f = filled();
    expect(text(saved({ ...f, tenant: { ...f.tenant, title: "Mrs." } }))).toContain("admits her heirs");
  });
  it("makes a PDF, with room for the stamp when asked, whatever is typed", async () => {
    const f = filled();
    const doc = saved({ ...f, owner: { ...f.owner, address: "x".repeat(300) }, tenant: { ...f.tenant, name: "José ₹ राम" } });
    const pages = async (o) => (await PDFDocument.load(await agreementPdf(doc, o))).getPageCount();
    const plain = await pages();
    expect(await pages({ stampSpace: true })).toBeGreaterThanOrEqual(plain);
    expect(pdfName({ tenant_name: "A/B: C" })).toBe("Rent agreement - AB C.pdf");
  });
});

describe("the form", () => {
  it("asks only for what's needed", () => {
    expect(Object.keys(checkShopForm(emptyShopForm())).sort()).toEqual(["area", "flat_no", "owner.name", "rent", "start_date", "tenant.mobile", "tenant.name"]);
    expect(checkShopForm(filled())).toEqual({});
  });
  it("catches what can't be right", () => {
    const f = filled();
    const e = checkShopForm({ ...f, pincode: "56", map_link: "https://evil.in", owner: { ...f.owner, name: "राम", email: "x@" }, tenant: { ...f.tenant, aadhaar: "123" }, broker: { ...f.broker, mobile: "12" } });
    expect(Object.keys(e).sort()).toEqual(["broker.mobile", "map_link", "owner.email", "owner.name", "pincode", "tenant.aadhaar"]);
  });
  it("accepts a number the number lock is hiding", () => {
    const f = filled();
    expect(checkShopForm({ ...f, tenant: { ...f.tenant, mobile: "5980000011" } })).toEqual({});
  });
  it("comes back the same to edit", () => {
    const f = filled();
    expect(toShopPayload(formFromAgreement(saved(f)))).toEqual({ ...toShopPayload(f), id: "a1", client_key: null });
  });
  it("copies the flat and owner, never the last tenant", () => {
    const c = copyForm(saved(filled()));
    expect([c.id, c.tenant.name, c.tenant.aadhaar, c.tenant.mobile, c.start_date]).toEqual(["", "", "", "", ""]);
    expect([c.owner.name, c.flat_no, c.rent]).toEqual(["Test Owner", "No. 14", "19950"]);
    expect(c.client_key).toBeTruthy();
  });
  it("renews from the end date with the agreed increase", () => {
    const r = renewForm(saved(filled()));
    expect([r.renewed_from, r.start_date, r.rent, r.tenant.name, r.id]).toEqual(["a1", "2027-07-12", "20948", "Test Tenant", ""]);
  });
  it("fills from an online request", () => {
    const f = formFromAgreement({ id: "o1", source: "online", city: "Bengaluru", rent: 30000, deposit: 0, start_date: "2026-09-01", duration_months: 11, tenant_aadhaar: null,
      details: { area: "HSR Layout", flat_type: "2BHK", owner_address: "Mysore", address_parts: { building: "Sunrise", flat_no: "2B", street: "5th Main", locality: "Sector 2", pincode: "560102" } },
      parties: [{ role: "tenant", name: "T", mobile: "9800000011" }] });
    expect([f.flat_type, f.owner.address, fullAddress(f)]).toEqual(["2 BHK", "Mysore", "2B, Sunrise, 5th Main, Sector 2, HSR Layout, Bangalore-560102"]);
  });
});

describe("links", () => {
  it("opens each person's own app", () => {
    const at = (hostname) => ({ protocol: "https:", hostname });
    expect(appOrigin("broker", at("www.moveazy.co.in"))).toBe("https://partners.moveazy.co.in");
    expect(appOrigin("owner", at("moveazy.co.in"))).toBe("https://owners.moveazy.co.in");
    expect(appOrigin("tenant", at("vendor.moveazy.co.in"))).toBe("https://www.moveazy.co.in");
  });
  afterEach(() => vi.unstubAllGlobals());
  it("keeps the token after the #", () => {
    vi.stubGlobal("window", { location: { protocol: "https:", hostname: "vendor.moveazy.co.in" } });
    expect(shareUrl(TOKEN)).toBe(`https://www.moveazy.co.in/agreement#${TOKEN}`);
    expect(new URL(shareUrl(TOKEN)).hash).toBe(`#${TOKEN}`);
    expect(tokenFromHash(`#${TOKEN}`)).toBe(TOKEN);
    expect(tokenFromHash(`#t=${TOKEN}`)).toBe(TOKEN);
    expect(tokenFromHash("#access_token=x")).toBe("");
    const wa = decodeURIComponent(waShareAgreement({ name: "Sam", mobile: "+91 98000 00011", sign_token: TOKEN }, { details: { address: "14, HSR" } }));
    expect(wa).toContain("wa.me/919800000011");
    expect(wa).toContain("View your agreement: ");
  });
});
