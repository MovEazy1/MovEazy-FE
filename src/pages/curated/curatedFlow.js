/** Where a customer is in a curated list (pages/CuratedProperties.jsx; drawn first by api/_teamCuratedPrepaint.js). */

import { flatHeadingWithArea } from "../../lib/flatHeading";

/** Statuses that mean a flat has been answered for. */
export const ANSWERED = new Set(["liked", "disliked", "okay", "visit_scheduled", "visited", "rejected"]);
const LIKED = new Set(["liked", "okay", "visit_scheduled", "visited"]);
export const isAnswered = (status) => ANSWERED.has(status);

/** The next flat to ask about after position `from`, going round to ones passed by; -1 when all are answered. */
export function nextOpen(ids, reactions, from = -1) {
  const open = (i) => !isAnswered(reactions[ids[i]]);
  for (let i = from + 1; i < ids.length; i++) if (open(i)) return i;
  for (let i = 0; i <= from && i < ids.length; i++) if (open(i)) return i;
  return -1;
}

/** Their liked flats (booked ones first, soonest first) and the ones they skipped. */
export function splitAnswers(listings, reactions, visits = {}) {
  const when = (l) => (visits[l.id] ? new Date(visits[l.id].slot_at || 0).getTime() || Number.MAX_SAFE_INTEGER - 1 : Number.MAX_SAFE_INTEGER);
  const liked = listings.filter((l) => visits[l.id] || LIKED.has(reactions[l.id]));
  return {
    liked: liked.map((l, i) => [l, i]).sort((a, b) => when(a[0]) - when(b[0]) || a[1] - b[1]).map(([l]) => l),
    skipped: listings.filter((l) => !visits[l.id] && isAnswered(reactions[l.id]) && !LIKED.has(reactions[l.id])),
  };
}

const flatLine = (l) =>
  `${flatHeadingWithArea(l)}${l.monthlyRent ? `, ₹${Number(l.monthlyRent).toLocaleString("en-IN")}` : ""} (${l.code || l.id})`;

/** The WhatsApp to MovEazy at the end of the list. */
export function askMessage(kind, { name = "", liked = [] } = {}) {
  const who = name ? ` This is ${name}.` : "";
  if (kind === "visits") return `Hi MovEazy,${who} Please arrange visits for the flats I liked:\n${liked.map((l, i) => `${i + 1}. ${flatLine(l)}`).join("\n")}`;
  return liked.length
    ? `Hi MovEazy,${who} Please share some more flat options.`
    : `Hi MovEazy,${who} I didn't like the flats in this list. Please share some more options.`;
}
