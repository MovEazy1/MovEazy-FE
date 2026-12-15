// @vitest-environment jsdom
// The type-ahead area box (CRM property form, tenant sign-up): best match
// first as you type, keyboard and tap, nothing outside the list.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import AreaCombo from "./AreaCombo";
import { livingTier } from "../lib/geocode";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const NAMES = ["BTM", "Bellandur", "HSR", "HSR Extension", "Harlur Road", "Koramangala", "Whitefield"];
let picked;
function Form() {
  const [area, setArea] = useState("");
  picked = area;
  return <AreaCombo value={area} onChange={setArea} names={NAMES} cityName="Bangalore" />;
}

let host, root;
beforeEach(() => {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root.render(<Form />));
});
afterEach(() => { act(() => root.unmount()); host.remove(); });

const input = () => host.querySelector("input");
const options = () => [...host.querySelectorAll("[role=option]")].map((li) => li.textContent);
const type = (text) => {
  const el = input();
  act(() => { el.focus(); el.dispatchEvent(new FocusEvent("focusin", { bubbles: true })); });
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
  act(() => { setter.call(el, text); el.dispatchEvent(new Event("input", { bubbles: true })); });
};
const key = (k) => act(() => { input().dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true })); });

describe("AreaCombo", () => {
  it("opens on the whole list, like a dropdown", () => {
    act(() => { input().focus(); });
    expect(options()).toEqual(NAMES);
  });
  it("'hsr' → HSR, HSR Extension; Enter picks the first", () => {
    type("hsr");
    expect(options()).toEqual(["HSR", "HSR Extension"]);
    key("Enter");
    expect(picked).toBe("HSR");
  });
  it("↓ then Enter picks the second", () => {
    type("hsr");
    key("ArrowDown");
    key("Enter");
    expect(picked).toBe("HSR Extension");
  });
  it("a tap picks", () => {
    type("kor");
    act(() => { host.querySelector("[role=option]").dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true })); });
    expect(picked).toBe("Koramangala");
  });
  it("nothing matching: says so, names the city, picks nothing", () => {
    type("powai");
    expect(options()).toEqual([]);
    expect(host.textContent).toContain("No area called “powai” in Bangalore — pick the closest one.");
    key("Enter");
    expect(picked).toBe("");
  });
});

describe("map search: places to live only", () => {
  it("areas, societies, roads and landmarks — by tier", () => {
    expect(livingTier({ name: "HSR Layout", osm_key: "place", osm_value: "suburb" })).toBe(1);
    expect(livingTier({ name: "Sobha Ivory", osm_key: "landuse", osm_value: "residential" })).toBe(2);
    expect(livingTier({ name: "Sobha Elite", osm_key: "building", osm_value: "apartments" })).toBe(2);
    expect(livingTier({ name: "27th Main Road", osm_key: "highway", osm_value: "residential" })).toBe(3);
    expect(livingTier({ name: "Indiranagar", osm_key: "railway", osm_value: "station" })).toBe(4);
    expect(livingTier({ name: "Manyata Tech Park", osm_key: "landuse", osm_value: "commercial" })).toBe(4);
  });
  it("never shops, cafes, gyms, spas, clinics, offices or bus stops", () => {
    for (const [k, v] of [["amenity", "cafe"], ["shop", "beauty"], ["leisure", "sports_centre"], ["amenity", "hospital"], ["amenity", "fast_food"],
      ["office", "government"], ["highway", "bus_stop"], ["building", "commercial"], ["building", "yes"], ["information", "map"]]) {
      expect(livingTier({ name: "HSR Something", osm_key: k, osm_value: v })).toBe(0);
    }
    expect(livingTier({ name: "HSR Square", osm_key: "landuse", osm_value: "commercial" })).toBe(0);
  });
});
