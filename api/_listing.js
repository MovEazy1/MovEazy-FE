/**
 * Shared listing lookup for the share endpoints.
 *
 * Runs in Vercel's edge runtime, so it talks to Supabase over REST rather than
 * with the JS client. Uses the same publishable key the browser uses — the
 * `inventory` table already allows anyone to read published rows, which is
 * exactly the set of listings we'd ever put a public preview on.
 *
 * Vercel exposes every project env var to functions, so the VITE_-prefixed ones
 * already configured for the build are readable here too. No new setup.
 */

import { flatHeading } from "./_flatHeading.js";

const SUPABASE_URL = process.env.VITE_SUPABASE_URL || "";
const SUPABASE_KEY =
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_ANON_KEY || "";

const FIELDS =
  "property_id,title,area,city,rent,deposit,flat_type,bedrooms,bathrooms," +
  "furnishing,amenities,description,images,cover_image_url,status";

/**
 * The query filter that finds one flat by either of its ids: the internal
 * property_id (MZ-H5UT35) or the human code (BLR-HSR-00419). Both are stored
 * uppercase. Null for anything that isn't shaped like an id.
 */
export function listingRefFilter(ref) {
  const id = String(ref || "").trim().toUpperCase();
  if (!/^[A-Z0-9-]{3,40}$/.test(id)) return null;
  return `or=${encodeURIComponent(`(property_id.eq.${id},code.eq.${id})`)}`;
}

/** A published listing, or null. Never throws — a preview must not 500. */
export async function fetchListing(propertyId) {
  const filter = listingRefFilter(propertyId);
  if (!filter || !SUPABASE_URL || !SUPABASE_KEY) return null;

  try {
    // Matches the old MZ- id or the new code, so /p/BLR-HSR-00419 previews too.
    const url =
      `${SUPABASE_URL}/rest/v1/inventory` +
      `?select=${encodeURIComponent(FIELDS)}` +
      `&${filter}` +
      `&status=eq.published&limit=1`;

    const res = await fetch(url, {
      headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` },
    });
    if (!res.ok) return null;
    const rows = await res.json();
    return Array.isArray(rows) && rows.length ? rows[0] : null;
  } catch {
    return null;
  }
}

// A listing's media lives in one array, videos included. Satori draws stills —
// an <img> pointed at an .mp4 renders as a blank tile — so the collage takes
// photos only, and a video-only listing falls through to the branded card.
// Deliberately duplicated from src/lib/listingMedia.js: this runs in the edge
// runtime, which bundles from api/ alone.
const VIDEO_EXT = /\.(mp4|m4v|webm|ogv|ogg|mov|qt|3gp)(?:[?#]|$)/i;

/** The photo a framed cover was cut from (src/lib/coverCrop.js), or "". */
function framedFrom(cover) {
  const s = String(cover || "");
  return /\/cover-\d+\.jpe?g\?/i.test(s) ? new URLSearchParams(s.split("?")[1]).get("src") || "" : "";
}

/** Up to `max` usable photo URLs, cover first, de-duplicated (a framed cover
 *  stands in for the photo it was cut from), no videos. */
export function photosOf(listing, max = 4) {
  const framed = framedFrom(listing?.cover_image_url);
  const all = [listing?.cover_image_url, ...(listing?.images ?? [])]
    .map((u) => String(u || "").trim())
    .filter((u) => u.startsWith("http") && !VIDEO_EXT.test(u.split("?")[0]) && (!framed || u.split("?")[0] !== framed));
  return [...new Set(all)].slice(0, max);
}

export const inr = (n) =>
  Number.isFinite(Number(n)) && Number(n) > 0 ? `₹${Number(n).toLocaleString("en-IN")}` : "";

/** "2 BHK in Purva Skywood — ₹22,500"; the area when the flat has no name. */
export function listingTitle(listing) {
  if (!listing) return "MovEazy — find your next home";
  const rent = inr(listing.rent);
  return rent ? `${flatHeading(listing)} — ${rent}` : flatHeading(listing);
}

/**
 * Changes whenever anything drawn on the share picture does (name, rent,
 * photos). It goes in the picture's address, so a renamed flat gets a new
 * picture at once while an unchanged one stays cached.
 */
export function previewVersion(listing) {
  if (!listing) return "0";
  let h = 2166136261;
  for (const c of JSON.stringify([flatHeading(listing), inr(listing.rent), photosOf(listing)])) {
    h = Math.imul(h ^ c.codePointAt(0), 16777619) >>> 0;
  }
  return h.toString(36);
}

export function listingDescription(listing) {
  if (!listing) return "Real listings, verified owners, same-day visits.";
  const bits = [
    listing.furnishing,
    listing.bedrooms ? `${listing.bedrooms} bed` : "",
    listing.bathrooms ? `${listing.bathrooms} bath` : "",
    listing.deposit ? `${inr(listing.deposit)} deposit` : "",
    ...(listing.amenities ?? []).slice(0, 3),
  ].filter(Boolean);
  return bits.length ? bits.join(" · ") : String(listing.description || "").slice(0, 160);
}

/**
 * The columns the flat page itself reads (src/lib/inventory.js
 * PUBLIC_INVENTORY_COLS — a test keeps the two the same), so the row this
 * fetches can go into the page and spare the app its own request.
 */
export const APP_LISTING_COLS =
  "property_id, posted_by, city, area, nearby_areas, full_address, landmark, " +
  "latitude, longitude, rent, deposit, available_from, flat_type, bedrooms, " +
  "bathrooms, furnishing, max_flatmates, gender_pref, occupants_allowed, maintenance, " +
  "floor_number, total_floors, " +
  "amenities, lifestyle, house_rules, title, description, images, " +
  "cover_image_url, status, is_verified, view_count, created_at, updated_at, rent_flag, code";

/** The flat page's row for a published flat, exactly as the app would get it, or null. Never throws. */
export async function fetchAppListingRow(propertyId) {
  const filter = listingRefFilter(propertyId);
  if (!filter || !SUPABASE_URL || !SUPABASE_KEY) return null;
  try {
    const res = await fetch(
      // Match the internal id OR the human code (BLR-HSR-00142), both uppercase.
      `${SUPABASE_URL}/rest/v1/inventory?select=${encodeURIComponent(APP_LISTING_COLS)}&${filter}&limit=1`,
      { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` } },
    );
    if (!res.ok) return null;
    const rows = await res.json();
    return Array.isArray(rows) && rows[0]?.status === "published" ? rows[0] : null;
  } catch {
    return null;
  }
}

/** Escape for interpolation into an HTML attribute. */
export function esc(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
