/**
 * The CRM's view of leads' rental-guide weightage: for a set of clients,
 * each one's weights, levels, budget and offices, with the city's area
 * profiles — what scoreMatch() needs (req.guide) to rank flats by what each
 * lead cares about. Areas load once per page.
 */
import { useEffect, useState } from "react";
import { fetchCrmGuideProfiles, fetchGuideAreas } from "./guideApi";

const areaCache = new Map();
const areasFor = (city) => {
  const c = city || "Bengaluru";
  if (!areaCache.has(c)) areaCache.set(c, fetchGuideAreas(c).catch(() => []));
  return areaCache.get(c);
};

/** → Map(clientId → guide) (empty until loaded; clients without a weightage are left out). */
export function useLeadGuides(clientIds, city = "Bengaluru") {
  const key = [...(clientIds || [])].sort().join(",");
  const [map, setMap] = useState(() => new Map());
  useEffect(() => {
    let live = true;
    const ids = key ? key.split(",") : [];
    if (!ids.length) { setMap(new Map()); return undefined; }
    Promise.all([fetchCrmGuideProfiles(ids), areasFor(city)]).then(([rows, areas]) => {
      if (!live) return;
      setMap(new Map((rows || []).map((r) => [r.client_id, {
        weights: r.weights, levels: r.levels || {}, budget: Number(r.plan?.budget) || null,
        people: (r.plan?.people || []).filter((p) => Number.isFinite(p?.lat)), areas,
      }])));
    }, () => {});
    return () => { live = false; };
  }, [key, city]);
  return map;
}
