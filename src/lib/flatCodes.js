/**
 * A flat's human code (BLR-HSR-00142) from its property_id, wherever only the
 * id is at hand.
 *
 * The id (MZ-…) stays the key in every table, route and write; the code is what
 * people see, type and search. Reads that carry both teach it here (learnCodes);
 * ids nobody has taught are asked for together, once
 * (MovEazy-BE/supabase/property_codes_everywhere.sql). Until a code is known —
 * or when there is none — the id is shown.
 */
import { supabase, isSupabaseConfigured } from "./supabase";

const codes = new Map(); // property_id → code ("" = asked, none)
const ids = new Map();   // code → property_id
const listeners = new Set();
const wanted = new Set();
let version = 0;
let timer = null;

const key = (v) => String(v ?? "").trim().toUpperCase();

/** Rows with property_id and code: remember them. Returns the rows. */
export function learnCodes(rows) {
  let changed = false;
  for (const r of rows ?? []) {
    const id = key(r?.property_id);
    const code = key(r?.code);
    if (!id || !code || codes.get(id) === code) continue;
    codes.set(id, code);
    ids.set(code, id);
    changed = true;
  }
  if (changed) { version += 1; listeners.forEach((f) => f()); }
  return rows;
}

/** The code to show for a flat (its row or its property_id); the id itself when no code is known. */
export function flatCode(flat) {
  if (flat && typeof flat === "object") return flat.code || flatCode(flat.property_id);
  return codes.get(key(flat)) || String(flat ?? "");
}

/** The property_id behind a code or an id, as far as this page has seen; else what was given. */
export const flatId = (ref) => ids.get(key(ref)) || String(ref ?? "").trim();

async function ask() {
  timer = null;
  const batch = [...wanted].slice(0, 500);
  batch.forEach((id) => { wanted.delete(id); codes.set(id, ""); });
  if (wanted.size) timer = setTimeout(ask, 0);
  try {
    const { data, error } = await supabase.rpc("property_codes_for", { p_ids: batch });
    if (error) throw error;
    learnCodes(data);
  } catch {
    // Shown as ids for now; asked again the next time one is drawn.
    batch.forEach((id) => { if (!codes.get(id)) codes.delete(id); });
  }
}

/** Ask for the codes of these ids, all the ones wanted in this moment in one request. */
export function wantCodes(list) {
  if (!isSupabaseConfigured || !supabase) return;
  for (const v of list ?? []) {
    const id = key(v);
    if (/^[A-Z0-9-]{4,40}$/.test(id) && !codes.has(id) && !ids.has(id)) wanted.add(id);
  }
  if (wanted.size && !timer) timer = setTimeout(ask, 0);
}

export const subscribeCodes = (f) => { listeners.add(f); return () => listeners.delete(f); };
export const codesVersion = () => version;

/**
 * A flat's id or code inside whatever was typed — on its own, or in the link it
 * came in ("https://www.moveazy.co.in/property/MZ-FQ5U48?utm_…"). "" when none.
 */
export function listingIdIn(query) {
  const s = String(query ?? "");
  // The internal id (MZ-FQ5U48) or the human code (BLR-HSR-00142, BLR-00142,
  // AE-DXB-JLT-00007) — on their own or inside a pasted link.
  const m = /\bMZ-[A-Z0-9]{4,}\b/i.exec(s)
    || /\b(?:[A-Z]{2}-)?[A-Z]{2,4}(?:-[A-Z0-9]{2,6})?-\d{4,}\b/i.exec(s);
  return m ? m[0].toUpperCase() : "";
}

/** Is this row the flat that id or code names? */
export const isFlat = (row, ref) => key(row?.property_id) === key(ref) || (Boolean(key(ref)) && key(flatCode(row)) === key(ref));

/** The flat behind an MZ- id or its code (BLR-HSR-00142), or "" when there is none. */
export async function findFlatId(typed) {
  const id = String(typed || "").trim().toUpperCase();
  if (!/^[A-Z0-9-]{4,30}$/.test(id) || !isSupabaseConfigured || !supabase) return "";
  const { data, error } = await supabase.from("inventory").select("property_id").or(`property_id.eq.${id},code.eq.${id}`).limit(1);
  if (error) throw error;
  return data?.[0]?.property_id ?? "";
}

const ID_IN_TEXT = /\bMZ-[A-Z0-9]{4,}\b/g;
/** The ids written inside a note or an alert. */
export const idsInText = (text) => String(text ?? "").match(ID_IN_TEXT) ?? [];
/** A saved note or alert ("Opened shared property MZ-8R8P7C") with each flat's code in place of its id. */
export const withCodes = (text) => String(text ?? "").replace(ID_IN_TEXT, (id) => flatCode(id));
