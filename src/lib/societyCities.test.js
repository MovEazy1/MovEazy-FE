import { describe, expect, it } from "vitest";
import { JOB_HUBS, OTHER_CITY_AREAS, otherCityAreaFor, otherCityParts } from "./societyCities";
import { ROADS, ZONES, cityOfRoad, osmParts, osmRows, roadFor, roadLabel, societiesQuery } from "./societyProspects";

describe("Mumbai and Gurugram areas", () => {
  it("keys are unique across every city and fit the road column", () => {
    const keys = ROADS.map((r) => r.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const k of keys) expect(k).toMatch(/^[a-z][a-z0-9_]{1,23}$/);
    expect(new Set(ZONES.map((z) => z.key)).size).toBe(ZONES.length);
  });

  it("files a Mumbai spot under the nearest area, anywhere in BMC", () => {
    expect(roadFor(19.1187, 72.9073, "Mumbai")).toBe("m_powai"); // Powai
    expect(roadFor(18.9151, 72.826, "Mumbai")).toBe("m_colaba");
    expect(roadFor(19.2489, 72.853, "Mumbai")).toBe("m_dahisar");
    expect(roadFor(19.1431, 72.8246, "Mumbai")).toBe("m_andheriw"); // Lokhandwala
    expect(roadFor(19.17, 72.955, "Mumbai")).toBe("m_mulund");
    expect(roadLabel("m_powai")).toBe("Powai");
    expect(cityOfRoad("m_powai")).toBe("Mumbai");
  });

  it("files Gurugram only inside the picked sectors, Cyber City and Udyog Vihar", () => {
    expect(roadFor(28.4549, 77.0859, "Gurugram")).toBe("g_s43");
    expect(roadFor(28.403, 77.0696, "Gurugram")).toBe("g_s65"); // Golf Course Ext Road
    expect(roadFor(28.3847, 77.022, "Gurugram")).toBe("g_s70a");
    expect(roadFor(28.4955, 77.0895, "Gurugram")).toBe("g_cybercity");
    expect(roadFor(28.4458, 77.0413, "Gurugram")).toBe("g_s32");
    expect(roadLabel("g_s70a")).toBe("Sector 70A");
    // Outside what's covered: old Sector 14, New Gurgaon (Sector 82), Dwarka Expressway (Sector 106).
    expect(roadFor(28.4738, 77.0472, "Gurugram")).toBe(null);
    expect(roadFor(28.392, 76.965, "Gurugram")).toBe(null);
    expect(roadFor(28.497, 77.0, "Gurugram")).toBe(null);
  });

  it("Bangalore keeps its own rules", () => {
    expect(roadFor(12.9116, 77.6474)).toBe("hsr");
    expect(roadFor(12.9116, 77.6474, "Bengaluru")).toBe("hsr");
    expect(cityOfRoad("hsr")).toBe("Bengaluru");
    expect(otherCityAreaFor("Pune", 18.52, 73.85)).toBe(null);
  });

  it("asks OpenStreetMap zone by zone, Mumbai inside the BMC boundary", () => {
    const parts = osmParts("Mumbai");
    expect(parts).toHaveLength(5);
    const q = societiesQuery(parts[0]);
    expect(q).toContain("area(id:3607964376,3607964375)->.city;");
    expect(q).toContain(`(${parts[0].box})(area.city)`);
    expect(q).not.toContain("12.855");
    const g = societiesQuery(otherCityParts("Gurugram")[0]);
    expect(g).not.toContain("area.city");
    // Every area is inside its zone's box.
    for (const city of ["Mumbai", "Gurugram"]) {
      const ps = otherCityParts(city);
      for (const a of OTHER_CITY_AREAS.filter((x) => x.city === city)) {
        const z = ZONES.find((x) => x.key === a.zone);
        const [s, w, n, e] = ps.find((p) => p.label === z.label).box.split(",").map(Number);
        expect(a.centre[0] > s && a.centre[0] < n && a.centre[1] > w && a.centre[1] < e).toBe(true);
      }
    }
  });

  it("import rows carry the city, and the area is the CRM's area name", () => {
    const rows = osmRows([
      { type: "way", id: 1, tags: { name: "Hiranandani Gardens Eden", landuse: "residential" }, bounds: { minlat: 19.117, maxlat: 19.119, minlon: 72.906, maxlon: 72.909 } },
      { type: "way", id: 2, tags: { name: "Far Away Heights", landuse: "residential" }, bounds: { minlat: 19.5, maxlat: 19.51, minlon: 72.8, maxlon: 72.81 } },
      { type: "way", id: 3, tags: { name: "Keshavji Naik Chawl", landuse: "residential" }, bounds: { minlat: 19.117, maxlat: 19.119, minlon: 72.906, maxlon: 72.909 } },
      { type: "way", id: 4, tags: { name: "Patilwadi", landuse: "residential" }, bounds: { minlat: 19.12, maxlat: 19.121, minlon: 72.906, maxlon: 72.909 } },
      { type: "way", id: 5, tags: { name: "Salpadevipada Daikrupa CHSL", landuse: "residential" }, bounds: { minlat: 19.172, maxlat: 19.173, minlon: 72.953, maxlon: 72.954 } },
    ], "Mumbai");
    // Not a chawl or a locality; a CHS with "pada" in its name stays.
    expect(rows.map((r) => r.place_id).sort()).toEqual(["osm-way-1", "osm-way-5"]);
    expect(rows.find((r) => r.place_id === "osm-way-1")).toMatchObject({ city: "Mumbai", road: "m_powai", area: "Powai" });
  });

  it("has job hubs for the brochure", () => {
    expect(JOB_HUBS.Mumbai.map((h) => h.name)).toContain("BKC");
    expect(JOB_HUBS.Gurugram.map((h) => h.name)).toContain("Cyber City");
  });
});
