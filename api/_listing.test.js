import { afterEach, describe, expect, it, vi } from "vitest";

// fetchListing reads the Supabase URL/key at import time.
vi.stubEnv("VITE_SUPABASE_URL", "https://x.supabase.co");
vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", "k");
const { photosOf, fetchListing, fetchAppListingRow, listingRefFilter } = await import("./_listing.js");

const decoded = (u) => decodeURIComponent(u);

describe("a flat is found by its old MZ- id or its new code", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("builds one filter that matches either id, uppercased", () => {
    expect(decoded(listingRefFilter("MZ-H5UT35"))).toBe("or=(property_id.eq.MZ-H5UT35,code.eq.MZ-H5UT35)");
    expect(decoded(listingRefFilter(" blr-hsr-00419 "))).toBe("or=(property_id.eq.BLR-HSR-00419,code.eq.BLR-HSR-00419)");
    expect(decoded(listingRefFilter("AE-DXB-JLT-00001"))).toBe("or=(property_id.eq.AE-DXB-JLT-00001,code.eq.AE-DXB-JLT-00001)");
  });

  it("refuses anything that isn't shaped like an id", () => {
    for (const bad of ["", null, "MZ", "MZ-1,status.eq.draft", "a b", "x)".repeat(3), "A".repeat(41)]) {
      expect(listingRefFilter(bad)).toBeNull();
    }
  });

  for (const ref of ["MZ-H5UT35", "BLR-HSR-00419"]) {
    it(`share preview (/p, /api/og) looks up ${ref} by id or code`, async () => {
      const fetchMock = vi.fn(async () => ({ ok: true, json: async () => [{ property_id: "MZ-H5UT35", code: "BLR-HSR-00419" }] }));
      vi.stubGlobal("fetch", fetchMock);
      expect(await fetchListing(ref)).toMatchObject({ property_id: "MZ-H5UT35" });
      const url = decoded(fetchMock.mock.calls[0][0]);
      expect(url).toContain(`or=(property_id.eq.${ref},code.eq.${ref})`);
      expect(url).toContain("status=eq.published");
    });

    it(`flat page prefill looks up ${ref} by id or code`, async () => {
      const fetchMock = vi.fn(async () => ({ ok: true, json: async () => [{ property_id: "MZ-H5UT35", status: "published" }] }));
      vi.stubGlobal("fetch", fetchMock);
      expect(await fetchAppListingRow(ref)).toMatchObject({ property_id: "MZ-H5UT35" });
      expect(decoded(fetchMock.mock.calls[0][0])).toContain(`or=(property_id.eq.${ref},code.eq.${ref})`);
    });
  }

  it("a bad id never reaches the database", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    expect(await fetchListing("MZ-1,status.eq.draft")).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("the collage's photos", () => {
  const at = (n) => `https://x/listings/inventory/MZ-1/${n}`;
  const snaps = [1, 2, 3, 4].map((n) => at(`17-vsnap-${n}.jpg`));
  it("shows all four stills of a flat that has only a video", () => {
    expect(photosOf({ cover_image_url: snaps[0], images: [...snaps, at("tour.mp4")] })).toEqual(snaps);
  });
  it("doesn't show a framed cover and the photo it was cut from", () => {
    const cover = `${at("cover-9.jpg")}?src=${encodeURIComponent(snaps[0])}&cx=0.5&cy=0.5&z=1`;
    expect(photosOf({ cover_image_url: cover, images: [...snaps, at("tour.mp4")] })).toEqual([cover, ...snaps.slice(1)]);
  });
});
