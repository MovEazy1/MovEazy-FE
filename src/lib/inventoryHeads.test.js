import { describe, expect, it } from "vitest";
import { countByGroup, describeDetail, kindLabel, requestWhatsAppText } from "./inventoryHeads";

describe("City Inventory Head log", () => {
  it("says what changed on a flat", () => {
    expect(describeDetail({ kind: "flat_edited", detail: { rent: [35000, 34000], status: ["draft", "published"] } }))
      .toBe("Rent: 35000 → 34000 · Status: draft → published");
    expect(describeDetail({ kind: "flat_edited", detail: { photos: [2, 5] } })).toBe("Photos: 2 → 5");
  });
  it("words actions, shares and requests", () => {
    expect(describeDetail({ kind: "client_action", detail: { type: "call", body: "Picked up" } })).toBe("call: Picked up");
    expect(describeDetail({ kind: "flat_shared", detail: { flat: "2 BHK · HSR", property_id: "BLR-HSR-1" } })).toBe("2 BHK · HSR — BLR-HSR-1");
    expect(describeDetail({ kind: "request_sent", detail: { partners: 3, client_name: "Asha" } })).toBe("3 partners · for Asha");
    expect(kindLabel("flat_added")).toBe("Flat added");
    expect(kindLabel("something_new")).toBe("something new");
  });
  it("counts by group", () => {
    const c = countByGroup([{ kind: "flat_added" }, { kind: "flat_edited" }, { kind: "request_sent" }, { kind: "view_client" }, { kind: "client_updated" }]);
    expect(c).toMatchObject({ flats: 2, requests: 1, views: 1, actions: 1, shared: 0, partners: 0 });
  });
  it("never puts the client in the partner's WhatsApp", () => {
    const t = requestWhatsAppText({ line: "2 BHK · HSR Layout · up to ₹40,000", note: "near metro", client_name: "Asha" }, "Ravi Kumar");
    expect(t).toMatch(/^Hi Ravi, MovEazy needs a flat:/);
    expect(t).toContain("2 BHK · HSR Layout");
    expect(t).toContain("near metro");
    expect(t).not.toContain("Asha");
    expect(t).toContain("/requests");
  });
});
