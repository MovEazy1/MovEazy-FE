/**
 * The list our team sent one person (/curated/<token>,
 * src/pages/CuratedProperties.jsx) as plain HTML, drawn before the app's code
 * arrives and replaced once the app has drawn (CuratedProperties hands over).
 * Opens where the app does: on the first flat not yet answered, as its property
 * page (api/property-page.js prepaint); or, once every flat has an answer, on
 * the ones they liked. Phones only, like the property page. The strip, the
 * buttons and the summary's styles are copied from CuratedProperties.jsx,
 * PropertyModal.jsx and curated/CuratedSummary.jsx: keep them in step.
 */
import { flatHeadingWithArea } from "./_flatHeading.js";
import { esc } from "./_listing.js";
import { FLAT_CSS, photosOf, prepaint, thumbUrl } from "./property-page.js";
import { withPrepaint } from "./_adPrepaint.js";

/** Statuses that mean a flat has been answered for (curated/curatedFlow.js). */
const ANSWERED = new Set(["liked", "disliked", "okay", "visit_scheduled", "visited", "rejected"]);
const LIKED = new Set(["liked", "okay", "visit_scheduled", "visited"]);

const icon = (size, paths, width = 2.2) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="flex-shrink:0">${paths}</svg>`;
const SPARK = icon(15, '<path d="M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z"/><path d="M20 2v4"/><path d="M22 4h-4"/><circle cx="4" cy="20" r="2"/>', 2.3);
const DOWN = icon(19, '<path d="M17 14V2"/><path d="M9 18.12 10 14H4.17a2 2 0 0 1-1.92-2.56l2.33-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.76a2 2 0 0 0-1.79 1.11L12 22a3.13 3.13 0 0 1-3-3.88Z"/>');
const HEART = icon(19, '<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/>');

const CSS = `${FLAT_CSS}
.mzt .mzp-panel{inset:0;border-radius:0}
.mzt .mzp-head{height:49px}
.mzt-bar{display:flex;align-items:center;justify-content:center;gap:8px;flex-shrink:0;padding:9px 14px;background:#E4F6F1;color:#0B6353;font-size:13px;font-weight:700;line-height:18px;border-bottom:1px solid #CCE9E1}
.mzt-foot{display:flex;gap:10px;flex-shrink:0;background:#fff;border-top:1px solid #DCE8E5;padding:10px 14px calc(10px + env(safe-area-inset-bottom))}
.mzt-foot span{flex:1;display:flex;align-items:center;justify-content:center;gap:9px;padding:14px 10px;border-radius:12px;font-size:16px;font-weight:700;line-height:24px;border:1.5px solid #CC3F28;color:#CC3F28}
.mzt-foot span:last-child{border-color:#0E7C68;background:#0E7C68;color:#fff}
.mzs{position:fixed;inset:0;overflow:hidden;background:#F7FAF8;color:#12211E;font-family:Manrope,system-ui,sans-serif;z-index:1}
.mzs-top{display:flex;align-items:center;justify-content:space-between;gap:12px;background:#04211D;color:#B9CFCA;padding:12px 16px;height:56px;box-sizing:border-box;font-size:12.5px;font-weight:600}
.mzs-col{padding:20px 16px}
.mzs h1{font:800 23px/1.25 Sora,Manrope,system-ui,sans-serif;margin:0 0 6px;text-wrap:balance}
.mzs p{margin:0 0 16px;font-size:14.5px;line-height:1.5;color:#4A5B57}
.mzs-card{display:flex;gap:12px;background:#fff;border:1px solid #DCE8E5;border-radius:16px;padding:12px;margin-bottom:12px}
.mzs-card img,.mzs-card i{flex:none;width:96px;height:84px;border-radius:11px;object-fit:cover;background:#E3ECE9}
.mzs-card b{display:block;font-size:17px;font-weight:800}
.mzs-card span{font-size:13.5px;color:#4A5B57}
@media(min-width:769px){#prerender{display:none}html.mz-pre #root{visibility:visible;pointer-events:auto}html.mz-pre #root *{animation-play-state:running!important}}`;

/** The rows in the list's order, as the page keeps them (gone ones drop out). */
export function teamListRows(open, rows) {
  const byId = new Map((rows || []).map((r) => [String(r.property_id), r]));
  return (open?.property_ids || []).map((id) => byId.get(String(id))).filter(Boolean);
}

/** The flat it opens on: the first not yet answered; -1 when all are (the summary). */
export function teamListStart(open, rows) {
  const r = open?.reactions || {};
  return rows.findIndex((row) => !ANSWERED.has(r[row.property_id]));
}

const thumb = (row) => { const p = photosOf(row)[0]; return p ? thumbUrl(p) : ""; };

function summary(open, rows) {
  const visits = open?.visits || {};
  const r = open?.reactions || {};
  const liked = rows.filter((row) => visits[row.property_id] || LIKED.has(r[row.property_id]));
  // Booked ones lead, as the page orders them; their times are the page's to word.
  const order = [...liked].sort((a, b) => (Date.parse(visits[a.property_id]?.slot_at) || Infinity) - (Date.parse(visits[b.property_id]?.slot_at) || Infinity) || 0);
  const first = String(open?.client_name || "").trim().split(/\s+/)[0];
  const head = !liked.length ? "None of these felt right?"
    : `${first ? `${first}, here` : "Here"} ${liked.length === 1 ? "is the flat" : `are the ${liked.length} flats`} you liked`;
  const sub = !liked.length ? "Tell us and we'll send you more flats to look at."
    : liked.some((row) => !visits[row.property_id]) ? "Pick a visit time for each flat, or ask us to arrange them all."
      : "Your visits are set. We'll keep this page updated.";
  return `<div class="mzs"><div class="mzs-top"><img src="/moveazy-logo-mint-dark.png" alt="MovEazy" width="95" height="24">${open?.agent_name ? `<span>Picked by ${esc(open.agent_name)}</span>` : ""}</div>`
    + `<div class="mzs-col"><h1>${esc(head)}</h1><p>${esc(sub)}</p>${order.slice(0, 5).map((row) => {
      const img = thumb(row);
      const rent = Number(row.rent) || 0;
      return `<div class="mzs-card">${img ? `<img src="${esc(img)}" alt="">` : "<i></i>"}<div><b>${rent ? `₹${rent.toLocaleString("en-IN")} / month` : "Rent on request"}</b><span>${esc(flatHeadingWithArea(row))}</span></div></div>`;
    }).join("")}</div></div>`;
}

/** The page as it opens on the list (`rows` in order, non-empty). */
export function teamCuratedPrepaint(open, rows, now = Date.now()) {
  const start = teamListStart(open, rows);
  if (start < 0) return summary(open, rows);
  const agent = String(open?.agent_name || "");
  return prepaint(rows[start], now, {
    cls: "mzt",
    bar: `<div class="mzt-bar">${SPARK}<span>Flat ${start + 1} of ${rows.length}${agent ? ` picked by ${esc(agent)}` : " picked for you"}</span></div>`,
    foot: `<div class="mzt-foot"><span>${DOWN}Not for me</span><span>${HEART}Like</span></div>`,
  });
}

/** The shell with the drawn page; the flat's photo asked for at once. */
export function withTeamCuratedPrepaint(html, open, rows) {
  const start = teamListStart(open, rows);
  const photo = start < 0 ? "" : thumb(rows[start]);
  const out = withPrepaint(html, CSS, teamCuratedPrepaint(open, rows), "/moveazy-logo-mint-dark.png");
  return photo ? out.replace("</head>", `<link rel="preload" as="image" href="${esc(photo)}" fetchpriority="high"></head>`) : out;
}
