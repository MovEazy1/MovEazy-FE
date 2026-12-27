// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { shareListing } from "./shareListing";

const flat = { id: "MZ-1", code: "BLR-HSR-00142", title: "2 BHK in Purva Skywood", bhk: "2 BHK", location: "HSR Layout", monthlyRent: 45000 };
const set = (k, v) => Object.defineProperty(navigator, k, { value: v, configurable: true });
afterEach(() => { set("share", undefined); set("clipboard", undefined); });

describe("sharing a flat", () => {
  it("puts that flat's own link inside the message", async () => {
    const share = vi.fn().mockResolvedValue();
    set("share", share);
    expect(await shareListing(flat)).toBe("shared");
    const { text } = share.mock.calls[0][0];
    expect(text).toContain("2 BHK in Purva Skywood · ₹45,000/month");
    expect(text).toMatch(/\/p\/BLR-HSR-00142\?utm_source=app/);
  });
  it("copies it where there is no share sheet, and leaves it when they cancel", async () => {
    const writeText = vi.fn().mockResolvedValue();
    set("clipboard", { writeText });
    expect(await shareListing(flat)).toBe("copied");
    expect(writeText.mock.calls[0][0]).toContain("/p/BLR-HSR-00142");
    set("share", vi.fn().mockRejectedValue(Object.assign(new Error(), { name: "AbortError" })));
    expect(await shareListing(flat)).toBe("cancelled");
    expect(writeText).toHaveBeenCalledTimes(1);
  });
  it("never shares a link to no flat", async () => {
    expect(await shareListing({})).toBe("");
  });
});
