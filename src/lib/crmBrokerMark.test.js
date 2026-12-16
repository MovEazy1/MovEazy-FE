import { describe, expect, it } from "vitest";
import { brokerIndex, brokerLine, brokerOf, brokerState, partnerInviteMessage, unmarkMessage } from "./crmBrokerMark";

const rows = [
  { phone: "9800000001", partner_status: "approved", in_directory: true, marked: true, marked_city: "Mumbai" },
  { phone: "9800000002", partner_status: null, in_directory: true, marked: true, marked_city: "Pune" },
  { phone: "9800000005", partner_status: null, in_directory: true, marked: false, marked_city: null },
  { phone: "9811111111", partner_status: "pending", in_directory: false, marked: false, marked_city: null },
  { phone: "", partner_status: "approved" },
];

describe("broker numbers", () => {
  const idx = brokerIndex(rows);
  it("finds a lead's number however it is written", () => {
    expect(brokerOf(idx, "+91 98000 00001")?.partner_status).toBe("approved");
    expect(brokerOf(idx, "919800000002")?.marked_city).toBe("Pune");
    expect(brokerOf(idx, "9876543210")).toBeNull();
    expect(brokerOf(idx, "")).toBeNull();
    expect(brokerOf(null, "9800000001")).toBeNull();
  });
  it("skips blank numbers", () => {
    expect(idx.size).toBe(4);
  });
  it("says where a number stands — partner first, then waiting, then directory", () => {
    expect(brokerState(brokerOf(idx, "9800000001"))).toBe("partner");
    expect(brokerState(brokerOf(idx, "9800000002"))).toBe("waiting");
    expect(brokerState(brokerOf(idx, "9800000005"))).toBe("directory");
    expect(brokerState(null)).toBe("none");
    expect(brokerLine(brokerOf(idx, "9811111111"))).toBe("MovEazy Partner · pending approval");
    expect(brokerLine(brokerOf(idx, "9800000002"))).toMatch(/Pune/);
    expect(brokerLine(null)).toBe("");
  });
});

describe("messages", () => {
  it("the invite greets by first name and carries the Partners app link, with no Premium or brokerage claims", () => {
    const m = partnerInviteMessage("Ravi Kumar");
    expect(m).toMatch(/^Hi Ravi,/);
    expect(m).toContain("https://partners.moveazy.co.in");
    expect(m).not.toMatch(/premium|brokerage|deposit/i);
    expect(partnerInviteMessage("")).toMatch(/^Hi, /);
  });
  it("undo says what happened to the partner", () => {
    expect(unmarkMessage({ partner_removed: true })).toMatch(/removed from MovEazy Partners/);
    expect(unmarkMessage({ stays_partner: true })).toMatch(/stay a partner/);
    expect(unmarkMessage({})).toBe("Broker mark undone");
  });
});
