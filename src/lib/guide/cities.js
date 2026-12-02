/**
 * The rental guide, city by city. Bengaluru first; another city joins by
 * adding its entry here and its data files (src/data/guide/<slug>-*.json,
 * built from OpenStreetMap by the same script) — the page, the engine, the
 * CRM editor and the database are already per city.
 *
 *   base    corridors (jammed roads), choke points, metro lines, office chips (small)
 *   shapes  the corridors' map lines (for the jam timer)
 *   net     the road network (for commute times; loaded by the worker)
 *   areas   the renting areas the results rank, with a centre each
 */
import { CITY_AREAS } from "../bangaloreAreas";

/** Bengaluru's renting areas: the CRM's city areas plus HSR and the roads around it. */
function bengaluruAreas() {
  const mid = (line) => line[Math.floor(line.length / 2)];
  const extra = [
    { key: "hsr", label: "HSR Layout", lat: 12.9116, lng: 77.6389 },
    { key: "sarjapur", label: "Sarjapur Road", lat: 12.9073, lng: 77.695 },
    { key: "haralur", label: "Haralur Road", lat: 12.9025, lng: 77.6608 },
    { key: "hosaroad", label: "Hosa Road", lat: 12.872, lng: 77.663 },
    { key: "kudlu", label: "Kudlu", lat: 12.8905, lng: 77.645 },
    { key: "silver", label: "Silver County Road", lat: 12.8925, lng: 77.664 },
    { key: "kasavanahalli", label: "Kasavanahalli", lat: 12.907, lng: 77.677 },
  ];
  return [
    ...extra,
    ...CITY_AREAS.map((a) => {
      const [lat, lng] = a.centre || mid(a.line);
      return { key: a.key, label: a.label, lat, lng };
    }),
  ];
}

/**
 * The basemap under the guide's own layers. OpenStreetMap's standard tiles
 * (Carto's free basemaps started asking for an API key in late 2026); one
 * place to swap in a keyed provider.
 */
export const BASEMAP = {
  url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  maxZoom: 19,
};

export const GUIDE_CITIES = {
  Bengaluru: {
    name: "Bengaluru",
    label: "Bangalore",
    slug: "bangalore",
    centre: [12.955, 77.64],
    zoom: 11,
    base: () => import("../../data/guide/bengaluru-base.json").then((m) => m.default),
    shapes: () => import("../../data/guide/bengaluru-shapes.json").then((m) => m.default),
    areas: bengaluruAreas,
  },
};

/** The guide for a city, or Bengaluru's when that city has none yet (→ { guide, fallback }). */
export function guideFor(city) {
  const own = GUIDE_CITIES[city];
  return own ? { guide: own, fallback: false } : { guide: GUIDE_CITIES.Bengaluru, fallback: true };
}
