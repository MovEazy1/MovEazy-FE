/**
 * For CRM screens that read their own rows (visits, payments, partner lists,
 * lead requests…): is this row in the city the CRM is showing? Rows point at
 * a client, a flat or a partner, whose city is known (CrmShell's shared data,
 * broker_partners.city). Anything with no city on record is Bengaluru's —
 * everything before the other cities was (multi_city.sql).
 */
import { useEffect, useMemo, useState } from "react";
import { useCrm } from "./CrmShell";
import { supabase, isSupabaseConfigured } from "../../lib/supabase";
import { DEFAULT_CITY, normalizeCity } from "../../lib/cities";
import { cityOfArea } from "../../lib/areas";

let partnerCities = null;
const partnerListeners = new Set();
/**
 * user_id → { city, extra } for every partner: their own city (Bengaluru before
 * multi_city.sql) and the extra cities the CRM gave them (partner_multi_city.sql).
 * A fresh read tells every screen using useCityFilter.
 */
export function fetchPartnerCities({ fresh = false } = {}) {
  if (partnerCities && !fresh) return partnerCities;
  partnerCities = (async () => {
    if (!isSupabaseConfigured || !supabase) return new Map();
    let { data, error } = await supabase.from("broker_partners").select("user_id,city,extra_cities");
    // Before partner_multi_city.sql: no extra cities yet.
    if (error) ({ data, error } = await supabase.from("broker_partners").select("user_id,city"));
    if (error) { partnerCities = null; return new Map(); }
    return new Map((data ?? []).map((p) => [p.user_id, {
      city: normalizeCity(p.city) || DEFAULT_CITY,
      extra: (p.extra_cities ?? []).map((c) => normalizeCity(c)).filter(Boolean),
    }]));
  })();
  if (fresh) partnerCities.then((m) => partnerListeners.forEach((fn) => fn(m)));
  return partnerCities;
}

/**
 * { all, city, client(id), user(id), flat(id), partner(id), area(name), ofClient(id), ofFlat(id), ofPartner(id), citiesOfPartner(id) }
 * — each test true when that row belongs on screen. `all`: nothing is filtered.
 */
export function useCityFilter() {
  const { allClients = [], allInventory = [], cityState, city } = useCrm() || {};
  const inCity = cityState?.inCity;
  const [partners, setPartners] = useState(null);
  useEffect(() => {
    let live = true;
    fetchPartnerCities().then((m) => live && setPartners(m));
    const on = (m) => live && setPartners(m);
    partnerListeners.add(on);
    return () => { live = false; partnerListeners.delete(on); };
  }, []);
  return useMemo(() => {
    const clientCity = new Map(allClients.map((c) => [c.id, c.city]));
    const userCity = new Map(allClients.filter((c) => c.user_id).map((c) => [c.user_id, c.city]));
    const flatCity = new Map(allInventory.map((i) => [i.property_id, i.city]));
    const ok = (c) => (inCity ? inCity(normalizeCity(c) || DEFAULT_CITY) : true);
    const ofClient = (id) => normalizeCity(clientCity.get(id)) || DEFAULT_CITY;
    const ofFlat = (id) => normalizeCity(flatCity.get(id)) || DEFAULT_CITY;
    const ofPartner = (id) => partners?.get(id)?.city || DEFAULT_CITY;
    const citiesOfPartner = (id) => [ofPartner(id), ...(partners?.get(id)?.extra ?? [])];
    return {
      all: !city || city === "all",
      city,
      ready: partners !== null,
      ok,
      client: (id) => ok(ofClient(id)),
      user: (id) => ok(userCity.get(id)),
      flat: (id) => ok(ofFlat(id)),
      // A partner shows in every city they work: their own and any extra ones.
      partner: (id) => citiesOfPartner(id).some(ok),
      area: (name) => ok(cityOfArea(name) || DEFAULT_CITY),
      ofClient, ofFlat, ofPartner, citiesOfPartner,
    };
  }, [allClients, allInventory, partners, inCity, city]);
}
