/**
 * What a flat is called, and which photo leads it: one rule for the app
 * (src/lib/flatHeading.js re-exports this) and the pages and previews drawn on
 * the server. It lives here because the edge functions bundle from api/ alone.
 *
 * The heading is always "<type> in <name>" — "2 BHK in Purva Skywood" — and
 * "<type> in <area>" when the lister gave no name. The name is kept in `title`.
 */
const squash = (t) => String(t || "").toLowerCase().replace(/[^a-z0-9]/g, "");
const LEADING_SIZE = /^\s*\d+(?:\.\d+)?\s*(?:bhk|rk)\s*(?:in|at|[-,·•|:])\s*/i;
const SAYS_SIZE = /\d\s*(?:bhk|rk)\b/i;
// A sentence about the flat rather than its name: "Bright flat with a balcony".
const DESCRIBES = /\b(?:with|near|spacious|bright|sunny|beautiful|furnished|available|for rent)\b/i;

const typeOf = (l) => String(l?.flat_type || l?.bhk || "").trim() || (Number(l?.bedrooms) > 0 ? `${l.bedrooms} BHK` : "");
const areaOf = (l) => String(l?.area || l?.location || "").trim();

/** The flat's or society's own name, without the type in front; "" when it only has the made-up "2 BHK in HSR". */
export function flatNameOf(l) {
  const title = String(l?.title || "").trim();
  const type = typeOf(l);
  const own = type && title.toLowerCase().startsWith(`${type.toLowerCase()} in `) ? title.slice(type.length + 4) : title.replace(LEADING_SIZE, "");
  const name = own.trim();
  const key = squash(name);
  if (!name || key === squash(type) || (key && squash(areaOf(l)).includes(key))) return "";
  return name;
}

/** "2 BHK in Purva Skywood", or "2 BHK in Harlur Road" without a name. */
export function flatHeading(l) {
  const type = typeOf(l);
  const name = flatNameOf(l);
  if (!name) return `${type || "Home"} in ${areaOf(l) || String(l?.city || "").trim() || "Bengaluru"}`;
  if (!type || SAYS_SIZE.test(name) || squash(name).includes(squash(type))) return name;
  return DESCRIBES.test(name) ? `${type} · ${name}` : `${type} in ${name}`;
}

/** The heading, then the area when the heading doesn't say it: "2 BHK in Purva Skywood, Harlur Road". */
export function flatHeadingWithArea(l, sep = ", ") {
  const heading = flatHeading(l);
  const area = areaOf(l);
  return area && !squash(heading).includes(squash(area)) ? `${heading}${sep}${area}` : heading;
}

/**
 * The photos with the chosen cover's photo first. A framed cover
 * (cover-<time>.jpg?src=<photo>, src/lib/coverCrop.js) names the photo it was
 * cut from; an older cover is simply one of the photos.
 */
export function coverFirst(coverUrl, images) {
  const list = (Array.isArray(images) ? images : []).filter(Boolean);
  const cover = String(coverUrl || "");
  const bare = (u) => String(u || "").split("?")[0];
  const from = bare(/\/cover-\d+\.jpe?g\?/i.test(cover) ? new URLSearchParams(cover.slice(cover.indexOf("?") + 1)).get("src") : cover);
  const at = from ? list.findIndex((u) => bare(u) === from) : -1;
  return at > 0 ? [list[at], ...list.slice(0, at), ...list.slice(at + 1)] : list;
}
