import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  LOST_REASONS, RECOMMEND, feedbackWhatsApp, movedInUrl, referralShareText, referralUrl, rentFormFromPrefill,
  storeReferral, storedReferral, validateFeedback,
} from "./movedIn";

describe("moved in", () => {
  beforeEach(() => {
    // vitest runs in node: a small in-memory localStorage.
    const store = new Map();
    globalThis.localStorage = {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
      clear: () => store.clear(),
    };
  });
  afterEach(() => { delete globalThis.localStorage; });

  it("offers exactly the five recommend picks the team asked for", () => {
    expect(RECOMMEND.map((r) => r.label)).toEqual(["MovEazy", "Ground brokers", "Housing", "NoBroker", "No platform as such"]);
  });

  it("lists NoBroker and Housing among the closed-outside reasons, with Other", () => {
    const ids = LOST_REASONS.map((r) => r.id);
    expect(ids).toEqual(expect.arrayContaining(["nobroker", "housing", "price", "not_found", "too_slow", "direct", "other"]));
  });

  it("needs all three ratings and a recommend pick", () => {
    expect(validateFeedback({})).toEqual(["speed", "coordination", "understanding", "recommend"]);
    expect(validateFeedback({ speed: 5, coordination: 4, understanding: 3, recommend: "moveazy" })).toEqual([]);
    expect(validateFeedback({ speed: 6, coordination: 4, understanding: 3, recommend: "moveazy" })).toEqual(["speed"]);
  });

  it("asks the partner rating only when a partner handled them", () => {
    const f = { speed: 5, coordination: 5, understanding: 5, recommend: "moveazy" };
    expect(validateFeedback(f)).toEqual([]);
    expect(validateFeedback(f, { hasPartner: true })).toEqual(["partner_rating"]);
  });

  it("asks why-not-us only for Closed outside, with text for Other", () => {
    const f = { speed: 2, coordination: 2, understanding: 2, recommend: "nobroker" };
    expect(validateFeedback(f, { outside: true })).toEqual(["lost_reason"]);
    expect(validateFeedback({ ...f, lost_reason: "other" }, { outside: true })).toEqual(["lost_other"]);
    expect(validateFeedback({ ...f, lost_reason: "other", lost_other: "Moved city" }, { outside: true })).toEqual([]);
  });

  it("prefills the rent agreement form from the flat", () => {
    const f = rentFormFromPrefill({
      city: "Bengaluru", area: "HSR Layout", address: "12, 5th Main", flat_type: "2 BHK", furnishing: "Semi furnished",
      rent: 41000, deposit: 120000, owner_name: "Ravi", owner_phone: "9822222222", tenant_name: "Asha", tenant_phone: "9800000001", tenant_email: "a@x.in",
    });
    expect(f.city).toBe("Bengaluru");
    expect(f.furnishing).toBe("Semi-furnished");
    expect(f.rent).toBe("41000");
    expect(f.owner).toMatchObject({ name: "Ravi", mobile: "9822222222" });
    expect(f.tenant).toMatchObject({ name: "Asha", mobile: "9800000001", email: "a@x.in", aadhaar: "" });
    expect(f.address.street).toBe("12, 5th Main");
    expect(f.duration_months).toBe(11);
  });

  it("an empty prefill is just the empty form", () => {
    const f = rentFormFromPrefill({});
    expect(f.rent).toBe("");
    expect(f.furnishing).toBe("Semi-furnished");
  });

  it("builds the WhatsApp to the client with their moved-in link", () => {
    const url = feedbackWhatsApp({ token: "abc", first_name: "Asha", phone: "98000 00001" }, { origin: "https://moveazy.co.in" });
    expect(url.startsWith("https://wa.me/919800000001?text=")).toBe(true);
    const text = decodeURIComponent(url.split("text=")[1]);
    expect(text).toContain("Hi Asha");
    expect(text).toContain(movedInUrl("abc"));
    expect(text).not.toMatch(/no brokerage|zero brokerage|deposit protection/i);
  });

  it("the referral share text carries the link and the ₹1,000", () => {
    expect(referralUrl("A1B2C3", "https://moveazy.co.in")).toBe("https://moveazy.co.in/r/A1B2C3");
    const t = referralShareText("Asha", "A1B2C3", "https://moveazy.co.in");
    expect(t).toContain("₹1,000 off the brokerage");
    expect(t).toContain("https://moveazy.co.in/r/A1B2C3");
  });

  it("keeps the first referral code a device arrives with", () => {
    storeReferral("a1b2c3");
    storeReferral("FFFFFF");
    expect(storedReferral()).toBe("A1B2C3");
  });

  it("ignores a junk code", () => {
    storeReferral("hello!");
    expect(storedReferral()).toBe("");
  });
});
