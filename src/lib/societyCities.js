/**
 * Society prospects outside Bangalore (decided 2026-11-29): which parts of
 * Mumbai and Gurugram the import covers, the areas a society is filed under
 * and the zones those are grouped in, and the job hubs on the brochure.
 * Bangalore's own areas and corridors stay in lib/bangaloreAreas.js and
 * lib/societyProspects.js.
 *
 *   Mumbai    BMC limits only — Colaba up to Dahisar, Mulund and Mankhurd —
 *             not Thane or Navi Mumbai. OpenStreetMap is asked inside the two
 *             districts that make up BMC (Mumbai City + Mumbai Suburban), so
 *             the edge is the real one; inside it, a society is filed under
 *             the nearest area.
 *   Gurugram  the rental belt the team picked: Sectors 42–68, Sector 32,
 *             Cyber City (CyberHub), Udyog Vihar and the whole of Golf Course
 *             Extension Road (to Sectors 69, 70, 70A and 72). A society must
 *             sit inside one of those, or it's left out.
 *
 * Area labels are the city's CRM area names (CRM → Areas), so a society and a
 * flat in the same place say the same thing; the ones the CRM didn't have are
 * added by MovEazy-BE/supabase/society_cities.sql. Keys are globally unique
 * (m_… Mumbai, g_… Gurugram) — the `road` column holds them.
 *
 * Centres are OpenStreetMap's place points (2026-11-29), a few filled in by hand.
 */
import { haversineKm } from "./geo";

/** [key, label, zone, [lat, lng], reach km] */
const MUMBAI = [
  ["m_colaba", "Colaba", "m_south", [18.9151, 72.826], 1.2],
  ["m_cuffe", "Cuffe Parade", "m_south", [18.9158, 72.8189], 0.8],
  ["m_nariman", "Nariman Point", "m_south", [18.929, 72.825], 1.0],
  ["m_marine", "Marine Lines", "m_south", [18.944, 72.8235], 1.0],
  ["m_girgaon", "Girgaon", "m_south", [18.954, 72.818], 0.9],
  ["m_malabar", "Malabar Hill", "m_south", [18.9582, 72.8034], 1.1],
  ["m_breach", "Breach Candy", "m_south", [18.9714, 72.8051], 0.9],
  ["m_tardeo", "Tardeo", "m_south", [18.971, 72.821], 1.0],
  ["m_byculla", "Byculla", "m_south", [18.979, 72.833], 1.3],
  ["m_worli", "Worli", "m_central", [19.0117, 72.8179], 1.3],
  ["m_lowerparel", "Lower Parel", "m_central", [19.003, 72.8303], 1.0],
  ["m_parel", "Parel", "m_central", [19.0084, 72.8425], 1.0],
  ["m_prabhadevi", "Prabhadevi", "m_central", [19.0149, 72.828], 0.9],
  ["m_dadar", "Dadar", "m_central", [19.0215, 72.8425], 1.1],
  ["m_mahim", "Mahim", "m_central", [19.0423, 72.8398], 1.0],
  ["m_matunga", "Matunga", "m_central", [19.029, 72.848], 0.9],
  ["m_wadala", "Wadala", "m_central", [19.0269, 72.8759], 1.4],
  ["m_sion", "Sion", "m_central", [19.04, 72.862], 1.0],
  ["m_bandraw", "Bandra West", "m_west", [19.0583, 72.8303], 1.2],
  ["m_bandrae", "Bandra East", "m_west", [19.0617, 72.8498], 1.2],
  ["m_khar", "Khar West", "m_west", [19.0725, 72.8337], 0.9],
  ["m_santacruzw", "Santacruz West", "m_west", [19.0844, 72.8373], 1.0],
  ["m_santacruze", "Santacruz East", "m_west", [19.081, 72.855], 1.1],
  ["m_vileparle", "Vile Parle", "m_west", [19.101, 72.846], 1.1],
  ["m_juhu", "Juhu", "m_west", [19.107, 72.8275], 1.1],
  ["m_andheriw", "Andheri West", "m_west", [19.1172, 72.834], 1.6],
  ["m_andherie", "Andheri East", "m_west", [19.1159, 72.8642], 1.7],
  ["m_jogeshwari", "Jogeshwari", "m_west", [19.136, 72.848], 1.1],
  ["m_goregaonw", "Goregaon West", "m_west", [19.1633, 72.8412], 1.2],
  ["m_goregaone", "Goregaon East", "m_west", [19.1693, 72.8603], 1.6],
  ["m_maladw", "Malad West", "m_west", [19.184, 72.8362], 1.4],
  ["m_malade", "Malad East", "m_west", [19.186, 72.8613], 1.3],
  ["m_kandivaliw", "Kandivali West", "m_west", [19.2055, 72.8399], 1.2],
  ["m_kandivalie", "Kandivali East", "m_west", [19.2052, 72.8676], 1.3],
  ["m_borivaliw", "Borivali West", "m_west", [19.231, 72.847], 1.3],
  ["m_borivalie", "Borivali East", "m_west", [19.2267, 72.8669], 1.3],
  ["m_dahisar", "Dahisar", "m_west", [19.2488, 72.858], 1.3],
  ["m_kurla", "Kurla", "m_east", [19.066, 72.88], 1.3],
  ["m_ghatkopar", "Ghatkopar", "m_east", [19.0865, 72.91], 1.4],
  ["m_chandivali", "Chandivali", "m_east", [19.1091, 72.8946], 1.0],
  ["m_powai", "Powai", "m_east", [19.1187, 72.9073], 1.5],
  ["m_vikhroli", "Vikhroli", "m_east", [19.116, 72.93], 1.2],
  ["m_kanjurmarg", "Kanjurmarg", "m_east", [19.129, 72.933], 1.0],
  ["m_bhandup", "Bhandup", "m_east", [19.142, 72.935], 1.3],
  ["m_mulund", "Mulund", "m_east", [19.172, 72.953], 1.6],
  ["m_chembur", "Chembur", "m_harbour", [19.0548, 72.898], 1.6],
  ["m_govandi", "Govandi", "m_harbour", [19.056, 72.915], 1.0],
  ["m_mankhurd", "Mankhurd", "m_harbour", [19.0521, 72.9339], 1.2],
];

/** Gurugram: each sector's centre, reach ~1 km (a sector is about a kilometre across). */
const GURUGRAM = [
  ["g_cybercity", "Cyber City", "g_cyber", [28.4955, 77.0895], 1.2],
  ["g_udyogvihar", "Udyog Vihar", "g_cyber", [28.502, 77.0835], 1.3],
  ...[
    ["42", [28.4559, 77.1085]], ["43", [28.4549, 77.0859]], ["52a", [28.4396, 77.0906]], ["53", [28.4415, 77.0968]],
    ["54", [28.4421, 77.1113]], ["55", [28.4274, 77.1098]], ["56", [28.4253, 77.0985]],
  ].map(([n, c]) => [`g_s${n}`, `Sector ${n.toUpperCase()}`, "g_gcr", c, 1.0]),
  ...[
    ["46", [28.4359, 77.0584]], ["47", [28.4252, 77.0475]], ["48", [28.4105, 77.0395]], ["49", [28.4129, 77.0498]],
    ["50", [28.4167, 77.0612]], ["51", [28.4287, 77.0667]],
  ].map(([n, c]) => [`g_s${n}`, `Sector ${n}`, "g_sohna", c, 1.0]),
  ...[
    ["32", [28.4458, 77.0413]], ["44", [28.4507, 77.0738]], ["45", [28.4449, 77.0664]], ["52", [28.4368, 77.0795]],
    ["57", [28.4232, 77.0804]],
  ].map(([n, c]) => [`g_s${n}`, `Sector ${n}`, "g_central", c, 1.0]),
  ...[
    ["58", [28.416, 77.1086]], ["59", [28.403, 77.1067]], ["60", [28.3986, 77.0978]], ["61", [28.411, 77.0964]],
    ["62", [28.4077, 77.0824]], ["63", [28.3964, 77.0865]], ["64", [28.3915, 77.0762]], ["65", [28.403, 77.0696]],
    ["66", [28.3974, 77.0539]], ["67", [28.3864, 77.0598]], ["68", [28.3889, 77.046]], ["69", [28.3961, 77.0372]],
    ["70", [28.3947, 77.0223]], ["70a", [28.3847, 77.022]], ["72", [28.4159, 77.0291]],
  ].map(([n, c]) => [`g_s${n}`, `Sector ${n.toUpperCase()}`, "g_gcer", c, 1.0]),
];

const ZONES_BY_CITY = {
  Mumbai: [
    { key: "m_south", label: "South Mumbai", color: "#9F1239" },
    { key: "m_central", label: "Central Mumbai", color: "#7C3AED" },
    { key: "m_west", label: "Western Suburbs", color: "#0369A1" },
    { key: "m_east", label: "Eastern Suburbs", color: "#0E7C68" },
    { key: "m_harbour", label: "Harbour", color: "#B45309" },
  ],
  Gurugram: [
    { key: "g_cyber", label: "Cyber City & Udyog Vihar", color: "#0369A1" },
    { key: "g_gcr", label: "Golf Course Road", color: "#0E7C68" },
    { key: "g_central", label: "Sector 32 & Sushant Lok", color: "#7C3AED" },
    { key: "g_sohna", label: "Sohna Road", color: "#B45309" },
    { key: "g_gcer", label: "Golf Course Extension Road", color: "#BE185D" },
  ],
};

export const SOCIETY_CITY_NAMES = Object.keys(ZONES_BY_CITY);

const build = (city, raw) => raw.map(([key, label, zone, centre, km]) => ({
  key, label, zone, city, centre, km, color: ZONES_BY_CITY[city].find((z) => z.key === zone).color,
}));
/** Every area of these cities: { key, label, zone, city, centre, km, color }. */
export const OTHER_CITY_AREAS = [...build("Mumbai", MUMBAI), ...build("Gurugram", GURUGRAM)];
/** Their zones, each with its city. */
export const OTHER_CITY_ZONES = Object.entries(ZONES_BY_CITY).flatMap(([city, zs]) => zs.map((z) => ({ ...z, city })));

/**
 * How a city is asked of OpenStreetMap and filed:
 *   osmArea   Overpass area ids the places must be inside (BMC = Mumbai City
 *             District rel 7964376 + Mumbai Suburban District rel 7964375)
 *   nearest   true: inside the city, the nearest area (by reach) wins with no
 *             limit; false: only inside an area's reach
 */
const RULES = {
  Mumbai: { osmArea: [3607964376, 3607964375], nearest: true },
  Gurugram: { osmArea: null, nearest: false },
};

/** The area key a spot in `city` is filed under, or null (outside what's covered). */
export function otherCityAreaFor(city, lat, lng) {
  const rule = RULES[city];
  if (!rule || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  let best = null;
  let bestScore = Infinity;
  for (const a of OTHER_CITY_AREAS) {
    if (a.city !== city) continue;
    const score = haversineKm(lat, lng, a.centre[0], a.centre[1]) / a.km;
    if ((rule.nearest || score <= 1) && score < bestScore) { best = a.key; bestScore = score; }
  }
  // Mumbai: inside BMC (OpenStreetMap checks that), so the nearest — but not
  // something kilometres off every centre (a stray point outside the city).
  if (rule.nearest && bestScore > 3) return null;
  return best;
}

/**
 * The parts of a city the import asks about, one zone at a time:
 * { label, box: "s,w,n,e", areaIds } — box holds the zone's areas and their reach.
 */
export function otherCityParts(city) {
  const kmLat = 1 / 111;
  return (ZONES_BY_CITY[city] || []).map((z) => {
    const pts = OTHER_CITY_AREAS.filter((a) => a.zone === z.key);
    const pad = (a) => a.km * (RULES[city].nearest ? 1.6 : 1);
    const s = Math.min(...pts.map((a) => a.centre[0] - pad(a) * kmLat));
    const n = Math.max(...pts.map((a) => a.centre[0] + pad(a) * kmLat));
    const w = Math.min(...pts.map((a) => a.centre[1] - (pad(a) * kmLat) / Math.cos((a.centre[0] * Math.PI) / 180)));
    const e = Math.max(...pts.map((a) => a.centre[1] + (pad(a) * kmLat) / Math.cos((a.centre[0] * Math.PI) / 180)));
    return { label: z.label, box: [s, w, n, e].map((v) => v.toFixed(4)).join(","), areaIds: RULES[city].osmArea };
  });
}

/** Where people in each city's societies work — the brochure's "Getting to work". */
export const JOB_HUBS = {
  Mumbai: [
    { name: "BKC", lat: 19.0662, lng: 72.8654 },
    { name: "Lower Parel", lat: 18.9982, lng: 72.8302 },
    { name: "Andheri MIDC / SEEPZ", lat: 19.1265, lng: 72.8727 },
    { name: "Powai (Hiranandani)", lat: 19.1176, lng: 72.9060 },
    { name: "Nariman Point", lat: 18.9256, lng: 72.8242 },
  ],
  Gurugram: [
    { name: "Cyber City", lat: 28.4950, lng: 77.0895 },
    { name: "Golf Course Road", lat: 28.4446, lng: 77.0994 },
    { name: "Udyog Vihar", lat: 28.5020, lng: 77.0835 },
    { name: "Sohna Road (Vatika)", lat: 28.4115, lng: 77.0421 },
  ],
};
