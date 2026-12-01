/**
 * The rental guide's reads and writes (MovEazy-BE/supabase/rental_guide.sql).
 *
 *   fetchGuide(city)           public: the team's settings + the CRM standard rents
 *   fetchGuideSocieties(city)  public: [name, lat, lng, page code | null] per society
 *   saveGuideSettings(city, s) CRM staff: replace the city's settings
 *   sendGuideFlats(plan)       "Send me flats here": the visitor's lead turns Active
 */
import { supabase, isSupabaseConfigured } from "../supabase";
import { leadKey } from "../leadIntake";

async function rpc(name, args) {
  if (!isSupabaseConfigured || !supabase) throw new Error("Not connected.");
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw new Error(error.message || "Something went wrong.");
  return data;
}

export const fetchGuide = (city) => rpc("rental_guide_get", { p_city: city });
export const fetchGuideSocieties = (city) => rpc("rental_guide_societies", { p_city: city }).then((r) => r ?? []);
export const saveGuideSettings = (city, settings) => rpc("crm_rental_guide_save", { p_city: city, p_settings: settings });
export const sendGuideFlats = (plan) => rpc("rental_guide_send_flats", { p_lead_key: leadKey() || null, p: plan });
