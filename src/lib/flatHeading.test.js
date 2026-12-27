import { describe, expect, it } from "vitest";
import { coverFirst, flatHeading, flatHeadingWithArea, flatNameOf } from "./flatHeading";

const flat = (title, over = {}) => ({ title, flat_type: "2 BHK", area: "Harlur Road", ...over });

describe("a flat's heading", () => {
  it("is the type and the name, however the name was typed", () => {
    for (const t of ["Purva Skywood", "2 BHK in Purva Skywood", "2BHK - Purva Skywood", "2 bhk at Purva Skywood"]) {
      expect(flatHeading(flat(t))).toBe("2 BHK in Purva Skywood");
    }
  });
  it("is the type and the area without a name", () => {
    for (const t of ["", null, "2 BHK in Harlur Road", "2 BHK", "Harlur Road"]) {
      expect(flatHeading(flat(t))).toBe("2 BHK in Harlur Road");
      expect(flatNameOf(flat(t))).toBe("");
    }
    expect(flatHeading(flat("2 BHK in HSR", { area: "HSR Layout" }))).toBe("2 BHK in HSR Layout");
    expect(flatHeading({})).toBe("Home in Bengaluru");
  });
  it("follows the type when that is changed later", () => {
    expect(flatHeading(flat("2 BHK in Purva Skywood", { flat_type: "3 BHK" }))).toBe("3 BHK in Purva Skywood");
  });
  it("leaves a written headline readable", () => {
    expect(flatHeading(flat("Bright 2 BHK with balcony"))).toBe("Bright 2 BHK with balcony");
    expect(flatHeading(flat("Spacious home near metro"))).toBe("2 BHK · Spacious home near metro");
  });
  it("handles a room in a shared flat, and the app's own listing shape", () => {
    const room = { flat_type: "Room in Preoccupied flat", area: "HSR" };
    expect(flatNameOf({ ...room, title: "Room in Preoccupied flat in HSR" })).toBe("");
    expect(flatNameOf({ ...room, title: "Room in Preoccupied flat in Green Glen" })).toBe("Green Glen");
    expect(flatHeading({ bhk: "2 BHK", location: "HSR", title: "Purva Skywood" })).toBe("2 BHK in Purva Skywood");
  });
  it("adds the area only when it isn't already said", () => {
    expect(flatHeadingWithArea(flat("Purva Skywood"))).toBe("2 BHK in Purva Skywood, Harlur Road");
    expect(flatHeadingWithArea(flat(""))).toBe("2 BHK in Harlur Road");
  });
});

describe("the cover's photo leads", () => {
  const u = (n) => `https://x/inventory/MZ-1/${n}.jpg`;
  it("lifts the photo a framed cover was cut from", () => {
    const cover = `https://x/inventory/MZ-1/cover-17.jpg?${new URLSearchParams({ src: u("b"), cx: "0.5" })}`;
    expect(coverFirst(cover, [u("a"), u("b"), u("c")])).toEqual([u("b"), u("a"), u("c")]);
  });
  it("lifts a plain cover, and changes nothing without one", () => {
    expect(coverFirst(u("c"), [u("a"), u("c")])).toEqual([u("c"), u("a")]);
    expect(coverFirst("", [u("a"), u("b")])).toEqual([u("a"), u("b")]);
    expect(coverFirst(u("gone"), [u("a")])).toEqual([u("a")]);
    expect(coverFirst(u("a"), null)).toEqual([]);
  });
});
