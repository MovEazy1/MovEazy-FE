/**
 * The picture WhatsApp shows for a shared property.
 *
 * A link preview gets exactly one image, so "four photos" means compositing them
 * into one — a 2×2 grid, or the best arrangement for however many the listing
 * actually has. Rendered on demand and cached hard at the edge, so only the
 * first fetch of a given link costs anything.
 *
 * Written with a tiny `h()` helper rather than JSX on purpose: this is a plain
 * Vite project, not Next, so nothing here is guaranteed to run a JSX transform
 * over /api. Satori accepts these plain element objects directly.
 */
import { flatHeading } from "./_flatHeading.js";
import { ImageResponse } from "@vercel/og";
import { fetchListing, photosOf, inr } from "./_listing.js";

export const config = { runtime: "edge" };

/**
 * Satori cannot lay out a single character without a real font file, and unlike
 * the Next.js integration nothing bundles one for us here — without this the
 * renderer fails and returns a zero-byte PNG, which previews as a broken image.
 * Fetched once per warm instance from the same Inter the site ships.
 */
/**
 * Satori needs a real font file and does NOT fall through between fonts of the
 * same family for missing glyphs — supplying Inter's latin and latin-ext subsets
 * together still rendered ₹ as a tofu box.
 *
 * So instead of guessing which subset holds which glyph, ask Google Fonts for a
 * subset containing exactly the characters this image draws, via the `text`
 * parameter. Requesting with an old User-Agent gets TrueType back; a modern one
 * gets woff2, which Satori can't read. The result is ~7KB and always complete.
 */
const fontCache = new Map();

async function fontFor(text) {
  const chars = [...new Set(`${text}MovEazy0123456789`)].join("");
  if (fontCache.has(chars)) return fontCache.get(chars);

  const cssUrl =
    "https://fonts.googleapis.com/css2?family=Inter:wght@700&text=" +
    encodeURIComponent(chars);
  const css = await fetch(cssUrl, {
    headers: { "User-Agent": "Mozilla/5.0 (Windows NT 6.1; WOW64)" },
  }).then((r) => r.text());

  const url = css.match(/src:\s*url\((https:[^)]+)\)/)?.[1];
  if (!url) throw new Error("no font url in Google Fonts response");

  const data = await fetch(url).then((r) => r.arrayBuffer());
  fontCache.set(chars, data);
  return data;
}

/**
 * Minimal element factory. Satori accepts these plain objects directly, so this
 * avoids depending on a JSX transform running over /api in a plain Vite project.
 */
const h = (type, props = {}, ...children) => ({
  type,
  props: { ...props, children: children.flat(Infinity).filter(Boolean) },
  key: null,
});

const INK = "#04211D";
const MINT = "#5EEAD4";
const CREAM = "#F4F2ED";
/**
 * Two sizes of the same picture, because the limit is WhatsApp's, not ours.
 *
 * `sm` is the default: 600x315, Facebook's documented minimum, holding the same
 * 1.91:1 ratio. 800x420 came out at 748KB and WhatsApp commonly declines to
 * render a preview much over ~600KB — resvg gives us no JPEG or quality knob, so
 * output dimensions are the only lever. WhatsApp displays around 500px wide, so
 * nothing visible is lost.
 *
 * `lg` is 1200x630 for a Facebook or Reddit feed card, which is shown far
 * larger and on desktop, where 600px wide is visibly soft. Neither has
 * WhatsApp's size ceiling, so there is no reason to send them the small one.
 */
const SIZES = {
  sm: { W: 600, H: 315, GAP: 4, rent: 30, line: 15, pad: "14px 18px", foot: 13, mark: 32 },
  lg: { W: 1200, H: 630, GAP: 8, rent: 60, line: 30, pad: "28px 36px", foot: 26, mark: 64 },
};

const tile = (src, width, height) =>
  h(
    "div",
    { style: { display: "flex", width, height, overflow: "hidden", background: "#0A2B25" } },
    h("img", { src, width, height, style: { objectFit: "cover" } }),
  );

/**
 * Arrange 1–4 photos so none of them look like a mistake: one fills the frame,
 * two split it, three give the first the left half, four make a grid.
 */
function collage(photos, { W, H, GAP }) {
  if (photos.length === 1) return tile(photos[0], W, H);

  const halfW = (W - GAP) / 2;
  const halfH = (H - GAP) / 2;

  if (photos.length === 2) {
    return h(
      "div",
      { style: { display: "flex", width: W, height: H, gap: GAP } },
      tile(photos[0], halfW, H),
      tile(photos[1], halfW, H),
    );
  }
  if (photos.length === 3) {
    return h(
      "div",
      { style: { display: "flex", width: W, height: H, gap: GAP } },
      tile(photos[0], halfW, H),
      h(
        "div",
        { style: { display: "flex", flexDirection: "column", width: halfW, height: H, gap: GAP } },
        tile(photos[1], halfW, halfH),
        tile(photos[2], halfW, halfH),
      ),
    );
  }
  return h(
    "div",
    { style: { display: "flex", flexWrap: "wrap", width: W, height: H, gap: GAP } },
    photos.slice(0, 4).map((src) => tile(src, halfW, halfH)),
  );
}

export default async function handler(req) {
  const { searchParams } = new URL(req.url);
  const size = SIZES[searchParams.get("size")] || SIZES.sm;
  const { W, H } = size;
  const listing = await fetchListing(searchParams.get("listingId"));
  const photos = photosOf(listing, 4);

  const rent = inr(listing?.rent);
  const line = listing ? flatHeading(listing) : "";

  const body = photos.length
    ? collage(photos, size)
    : h(
        "div",
        {
          style: {
            display: "flex", width: W, height: H, alignItems: "center",
            justifyContent: "center", background: INK, color: MINT,
            fontSize: size.mark, fontWeight: 700,
          },
        },
        "MovEazy",
      );

  // Price burned into the image: a WhatsApp preview truncates the caption on a
  // narrow screen, but the picture always shows in full.
  const overlay =
    rent || line
      ? h(
          "div",
          {
            style: {
              position: "absolute", left: 0, right: 0, bottom: 0,
              display: "flex", alignItems: "flex-end", justifyContent: "space-between",
              padding: size.pad,
              background: "linear-gradient(transparent, rgba(4,33,29,0.92))",
            },
          },
          h(
            "div",
            { style: { display: "flex", flexDirection: "column" } },
            rent && h("div", { style: { display: "flex", color: CREAM, fontSize: size.rent, fontWeight: 700 } }, rent),
            line && h("div", { style: { display: "flex", color: MINT, fontSize: size.line, marginTop: 3 } }, line),
          ),
          h("div", { style: { display: "flex", color: CREAM, fontSize: size.foot, opacity: 0.85 } }, "moveazy.co.in"),
        )
      : null;

  const image = h(
    "div",
    { style: { display: "flex", position: "relative", width: W, height: H, background: INK, fontFamily: "Inter" } },
    body,
    overlay,
  );

  // Kept long because the address changes with the flat (previewVersion); not
  // when the flat couldn't be read, or the blank card would stick for a day.
  const cache = listing ? "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800" : "public, max-age=60";
  const debug = searchParams.get("debug") === "1";

  try {
    const rendered = new ImageResponse(image, {
      width: W,
      height: H,
      fonts: [
        { name: "Inter", data: await fontFor(`${rent}${line}moveazy.co.in`), weight: 700, style: "normal" },
      ],
    });

    // ImageResponse streams its body, so a render failure surfaces *after* the
    // 200 headers are already committed — the client just gets an empty PNG and
    // nothing is catchable. Draining it here turns that into a real exception we
    // can fall back from.
    const buf = await rendered.arrayBuffer();
    if (!buf || buf.byteLength === 0) throw new Error("renderer produced an empty image");

    return new Response(buf, {
      headers: { "content-type": "image/png", "cache-control": cache },
    });
  } catch (err) {
    if (debug) {
      return new Response(
        `og render failed: ${err?.message || err}\n\nphotos:\n${photos.join("\n") || "(none)"}`,
        { status: 500, headers: { "content-type": "text/plain; charset=utf-8" } },
      );
    }
    // Never hand a crawler a broken image. One real photo of the flat beats a
    // zero-byte PNG, and the logo beats nothing at all.
    const fallback = photos[0] || `${new URL(req.url).origin}/og-share.jpg`;
    return new Response(null, {
      status: 302,
      headers: { location: fallback, "cache-control": "public, max-age=60" },
    });
  }
}
