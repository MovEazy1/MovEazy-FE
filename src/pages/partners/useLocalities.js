import { useCallback } from "react";
import { useAreas, useCitiesAreas } from "../../lib/areas";
import { cityLabel } from "../../lib/cities";
import { usePartner } from "./PartnerApp";

/**
 * Every locality a partner can pick: the CRM's list of areas (lib/areas.js)
 * for the partner's cities — their own (sign-up) city, plus any extra cities
 * the CRM gave them (partner_multi_city.sql) — A–Z. Pickers offer only these
 * (no free text), so a lead's "HSR" and a listing's "HSR Layout" can't drift
 * apart, and a Bengaluru partner never sees another city's places.
 * Search them with lib/areaSearch.js (searchAreas).
 */

/** The partner's own (sign-up) city. */
export function usePartnerCity() {
  const me = usePartner()?.me;
  return me?.city || me?.partner?.city || "";
}

/** All the partner's cities, their own first (partner_me's `cities`). */
export function usePartnerCities() {
  const me = usePartner()?.me;
  const home = me?.city || me?.partner?.city || "";
  const list = Array.isArray(me?.cities) && me.cities.length ? me.cities : [home].filter(Boolean);
  return list;
}

export function useLocalities() {
  return useCitiesAreas(usePartnerCities()).names;
}

/** The first few of the CRM's quick chips (the partner's own city): the areas offered before any search. */
export function usePopularAreas(n = 5) {
  return useAreas(usePartnerCity()).chips.slice(0, n);
}

/**
 * For a partner with more than one city: the city tag for an area ("Pune"),
 * else "" — a single-city partner sees no tags.
 */
export function useAreaCityTag() {
  const cities = usePartnerCities();
  const { cityOf } = useCitiesAreas(cities);
  const many = cities.length > 1;
  return useCallback((area) => (many ? cityLabel(cityOf(area)) : ""), [many, cityOf]);
}


/** "Bangalore", or "Bangalore or Pune" for a partner with more cities: where their areas are. */
export function usePartnerCitiesLabel() {
  return usePartnerCities().map((c) => cityLabel(c)).join(" or ");
}
