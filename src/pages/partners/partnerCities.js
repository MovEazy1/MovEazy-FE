/**
 * The partner's cities (partner_multi_city.sql), for small parts of the app
 * that must not import PartnerApp (partnerUi's cards): PartnerApp provides
 * them; their own city first.
 */
import { createContext, useCallback, useContext } from "react";
import { cityLabel } from "../../lib/cities";

export const PartnerCitiesContext = createContext([]);

/** A flat's or lead's city tag, for a partner with more than one city ("" otherwise). */
export function useCityTag() {
  const many = useContext(PartnerCitiesContext).length > 1;
  return useCallback((city) => (many && city ? cityLabel(city) : ""), [many]);
}
