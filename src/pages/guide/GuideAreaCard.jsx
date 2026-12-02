/**
 * What an area is like: its tags, typical rents for your flat type (and
 * society maintenance), its scores as dots, the team's notes, and nearby
 * alternatives. Shown in a result card when opened and on the map when an
 * area is tapped.
 */
import { inrShort } from "../../lib/guide/plan";

export const AREA_DOTS = [
  ["societies", "Gated societies"],
  ["walk", "Walkability"],
  ["cafes", "Cafes & eating out"],
  ["traffic", "Calm traffic"],
  ["safety", "Neighbourhood"],
  ["quiet", "Quiet streets"],
  ["green", "Parks & greenery"],
  ["schools", "Schools"],
];

/** A 1–5 score (or a society count) as five dots. */
function Dots({ value }) {
  const n = value === null || value === undefined ? 0 : Math.round(Number(value));
  return (
    <span className="rg-dots" aria-label={n ? `${n} out of 5` : "Not known"}>
      {[1, 2, 3, 4, 5].map((i) => <i key={i} className={i <= n ? "is-on" : ""} />)}
    </span>
  );
}

/** Societies count → 1–5 for the dots (0 → 1, 15+ → 5). */
const societyDots = (c) => (Number.isFinite(c) ? Math.max(1, Math.min(5, 1 + Math.round((c / 15) * 4))) : null);

/** "3 BHK in a society ≈ ₹70k + ₹6.5k maintenance". */
export function rentLine(rent, bhk) {
  if (!rent) return "";
  const t = String(bhk || "").replace(/^1 RK$/, "1 RK");
  const main = `${t} ${rent.kind === "society" ? "in a society" : "independent"} ≈ ${inrShort(rent.value)}`;
  const mnt = rent.kind === "society" ? (rent.maintenance ? ` + ${inrShort(rent.maintenance)} maintenance` : " + maintenance") : "";
  const other = rent.kind === "society" && rent.independent ? ` · independent ≈ ${inrShort(rent.independent)}`
    : rent.kind === "independent" && rent.society ? ` · society ≈ ${inrShort(rent.society)}` : "";
  return main + mnt + other;
}

export function AreaFacts({ area, bhk, labelOf, onArea }) {
  const s = area.profileScores || area.scores || {};
  return (
    <div className="rg-facts-box">
      {area.tags?.length > 0 && <div className="rg-tags">{area.tags.map((t) => <span key={t}>{t}</span>)}</div>}
      {area.rent && <p className="rg-rentline">{rentLine(area.rent, bhk)}</p>}
      <dl className="rg-dotlist">
        {AREA_DOTS.map(([k, label]) => (
          <div key={k}><dt>{label}</dt><dd><Dots value={k === "societies" ? (s.society ?? societyDots(area.societies)) : s[k]} />{k === "societies" && Number.isFinite(area.societies) ? <small title="Societies and apartment complexes on our map">{area.societies}</small> : null}</dd></div>
        ))}
      </dl>
      {area.notes && <p className="rg-areanote">{area.notes}</p>}
      {area.alternatives?.length > 0 && (
        <p className="rg-alts">Also look at:{" "}
          {area.alternatives.map((k, i) => (
            <span key={k}>{i > 0 && ", "}{onArea ? <button type="button" className="rg-link" onClick={(e) => { e.stopPropagation(); onArea(k); }}>{labelOf(k)}</button> : labelOf(k)}</span>
          ))}
        </p>
      )}
    </div>
  );
}
