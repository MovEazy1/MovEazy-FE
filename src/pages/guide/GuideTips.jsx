/**
 * The renting tips under the map: short cards that open into a picture and a
 * few lines. The words are the team's to change (CRM → Rental guide → Tips:
 * a blank line starts a new paragraph, "- " starts a list item); the
 * pictures, the budget calculator and the visit checklist are built in.
 */
import { useMemo, useState } from "react";
import { BadgeCheck, CalendarClock, ChevronDown, ClipboardCheck, Droplets, FileSignature, Scale, TrendingUp, Wallet } from "lucide-react";
import { brokerageBudget, inr } from "../../lib/guide/plan";

/** The tips' default words. `short` is the one line under the title. */
export const TIP_DEFAULTS = {
  timing: {
    title: "Timing decides your rent",
    short: "Why ready-to-move flats are cheaper",
    body: `While the old tenant is still living there and the move-in date is weeks away, owners usually ask the current rent plus 10–15%.

That margin shrinks as the vacating day comes closer. On the day the flat is vacated, rents usually settle around the old rent plus about 5%, after a little negotiation.

Once the flat is lying empty, every day costs the owner — and the price keeps getting softer.`,
    take: "Always look at flats that are ready for immediate move-in. Book early for a later date and you'll usually pay more.",
  },
  demand: {
    title: "It's demand and supply",
    short: "Why good flats go in days",
    body: `Rent in Bangalore is pure demand and supply. Areas next to the big tech parks have far more people looking than flats free, so the good ones go in days and owners don't need to bargain.

A flat that's free right now has to be filled now; a flat free in six weeks has time on its side. The same flat can cost you very different amounts depending on when you look and how fast you decide.`,
    take: "Shortlist fast, visit the same day, and decide when the numbers work.",
  },
  budget: {
    title: "Broker or not? Do the maths",
    short: "Your real budget, over your whole stay",
    body: `Don't fixate on "broker" or "without broker". What matters is what you pay over your whole stay.

Put in how long you'll stay and the most you'd pay for a flat without brokerage. The calculator shows the most rent worth paying for a flat with brokerage — anything up to that costs you the same or less over your stay.

We did exactly this across the flats we track: flats through brokers usually gave better value for the money.`,
    take: "Explore every option in your budget, with brokerage and without, and compare the total.",
  },
  ownerpays: {
    title: "Why rents look higher on 'owner-pays' websites",
    short: "The fee you can't see is still in your rent",
    body: `Some websites don't charge tenants. They charge the owners instead.

Owners don't swallow that cost — they push the rent up to make up for it. So you pay it every single month for your whole stay, and again when the rent is raised at renewal.`,
    take: "A lower one-time fee can cost more than a higher rent. Always compare the total for your stay.",
  },
  how: {
    title: "How MovEazy works",
    short: "We're mapping every broker in Bangalore",
    body: `Brokers hold the best on-ground inventory in Bangalore. Most good flats — especially the ready-to-move ones — reach a local broker long before they show up online.

So we're mapping every broker in the city and bringing their flats to you in one place: checked by our team, with same-day visits.`,
    take: "Tell us where you work and what you need — we bring you flats from every broker in your best areas.",
  },
  checks: {
    title: "Water, power & society checks",
    short: "The things you find out only after moving in",
    body: `- Water: Cauvery supply, or borewell and tankers? Ask how much the society spends on tankers in summer.
- Power backup: the whole flat, or only lifts and common areas?
- Maintenance: how much a month, and does the owner or the tenant pay it?
- Society rules: bachelors, pets, non-veg food, visitors after 10 pm, moving-in fees.
- Parking: a covered slot of your own, or first come first served?`,
    take: "Ask the society office, not only the owner.",
  },
  agreement: {
    title: "Agreement & yearly hike",
    short: "What to check before you sign",
    body: `- Agreements are usually for 11 months. Get the renewal hike written in — 5–10% a year is common.
- Notice period (usually 1–2 months) and any lock-in period.
- What can be taken from the deposit when you leave (painting, cleaning) and when it will be returned — in writing.
- The owner's ID and proof of ownership; who pays for repairs.
- Keep a dated photo record of the flat's condition on move-in day.`,
    take: "If it isn't written in the agreement, it wasn't agreed.",
  },
  visit: {
    title: "Visit checklist",
    short: "Tick these off on every visit",
    body: "",
    take: "",
  },
};

export const TIP_ORDER = ["timing", "demand", "budget", "ownerpays", "how", "checks", "agreement", "visit"];
const ICONS = { timing: CalendarClock, demand: TrendingUp, budget: Wallet, ownerpays: Scale, how: BadgeCheck, checks: Droplets, agreement: FileSignature, visit: ClipboardCheck };

const VISIT_ITEMS = [
  "Damp or seepage on walls and ceilings", "Sunlight and air in every room", "Water pressure in every tap and shower",
  "Mobile network and broadband in the flat", "Your parking slot", "Power backup — what it covers",
  "Lift and stairs", "Noise — main road, construction, bars", "Kitchen: exhaust, gas line, storage",
  "Wardrobes, fittings and flooring", "Security, CCTV and the gate", "The street after dark",
];

/** "- a\n- b" → list, blank line → paragraph. */
function Body({ text }) {
  const blocks = String(text || "").split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
  return blocks.map((b, i) => {
    const lines = b.split("\n").map((l) => l.trim());
    if (lines.every((l) => l.startsWith("- "))) return <ul key={i}>{lines.map((l, j) => <li key={j}>{l.slice(2)}</li>)}</ul>;
    return <p key={i}>{b}</p>;
  });
}

/** Rent over time: tenant still living → vacating day → lying empty. */
function Timeline() {
  return (
    <svg className="rg-timeline" viewBox="0 0 520 190" role="img" aria-label="Asking rent falls from old rent plus 10–15% while the tenant is living there, to about old rent plus 5% on the vacating day, and keeps falling while the flat is empty.">
      <defs>
        <linearGradient id="rgTl" x1="0" x2="1">
          <stop offset="0" stopColor="#DC2626" /><stop offset=".55" stopColor="#F59E0B" /><stop offset="1" stopColor="#10B981" />
        </linearGradient>
      </defs>
      <line x1="20" y1="150" x2="500" y2="150" stroke="#E4E1D8" strokeWidth="2" />
      <line x1="20" y1="118" x2="500" y2="118" stroke="#B9C9C4" strokeDasharray="4 5" />
      <text x="500" y="112" textAnchor="end" fontSize="12" fill="#5C6B67" fontWeight="700">old tenant's rent</text>
      <path d="M30 46 C 140 48, 200 70, 280 92 S 420 128, 495 140" fill="none" stroke="url(#rgTl)" strokeWidth="6" strokeLinecap="round" />
      <circle cx="30" cy="46" r="8" fill="#DC2626" /><circle cx="280" cy="92" r="8" fill="#F59E0B" /><circle cx="495" cy="140" r="8" fill="#10B981" />
      <text x="30" y="28" fontSize="14" fontWeight="800" fill="#0B1A17">+10–15%</text>
      <text x="280" y="74" textAnchor="middle" fontSize="14" fontWeight="800" fill="#0B1A17">≈ +5%</text>
      <text x="495" y="124" textAnchor="end" fontSize="13" fontWeight="800" fill="#0E7C68">keeps falling</text>
      <text x="30" y="176" fontSize="12.5" fontWeight="700" fill="#5C6B67">Tenant still living</text>
      <text x="280" y="176" textAnchor="middle" fontSize="12.5" fontWeight="700" fill="#5C6B67">Vacating day</text>
      <text x="495" y="176" textAnchor="end" fontSize="12.5" fontWeight="700" fill="#5C6B67">Lying empty</text>
    </svg>
  );
}

function BudgetCalc() {
  const [rent, setRent] = useState("40000");
  const [years, setYears] = useState("2");
  const R = Number(String(rent).replace(/[^\d]/g, ""));
  // Years asked (2 by default), months used: 2 years → 24 months. Half years count (1.5 → 18).
  const N = Math.round(Number(years) * 12);
  const b = brokerageBudget(R, N);
  const stay = `${Number(years)} year${Number(years) === 1 ? "" : "s"}`;
  return (
    <div className="rg-calc">
      <label>How many years will you stay?
        <input inputMode="decimal" value={years} aria-label="Years you'll stay"
          onChange={(e) => setYears(e.target.value.replace(/[^\d.]/g, "").replace(/(\..*)\./g, "$1").slice(0, 4))} />
      </label>
      <label>Most rent you'd pay for a flat without brokerage (₹ a month)
        <input inputMode="numeric" value={rent} onChange={(e) => setRent(e.target.value.replace(/[^\d]/g, "").slice(0, 7))} aria-label="Most rent without brokerage" />
      </label>
      {b > 0 ? (
        <div className="rg-calc-out" aria-live="polite">
          Your budget for flats with brokerage
          <b>{inr(b)} a month</b>
          {inr(R)} − {inr(R)} ÷ {N} months ({stay}). A flat with brokerage at up to {inr(b)} costs you about the same or less over {stay} as a {inr(R)} flat without — so look at both.
        </div>
      ) : <p className="rg-note">Put in your stay and your rent to see your budget.</p>}
    </div>
  );
}

function VisitList() {
  const [done, setDone] = useState(() => new Set());
  return (
    <ul className="rg-check">
      {VISIT_ITEMS.map((item) => (
        <li key={item}>
          <label className={done.has(item) ? "is-done" : ""}>
            <input type="checkbox" checked={done.has(item)} onChange={() => setDone((s) => { const n = new Set(s); if (n.has(item)) n.delete(item); else n.add(item); return n; })} />
            {item}
          </label>
        </li>
      ))}
    </ul>
  );
}

export default function GuideTips({ tips = {}, brokers = 0 }) {
  const [open, setOpen] = useState(() => new Set(["timing", "budget"]));
  const merged = useMemo(() => Object.fromEntries(TIP_ORDER.map((k) => [k, { ...TIP_DEFAULTS[k], ...(tips?.[k] || {}) }])), [tips]);
  const toggle = (k) => setOpen((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  return (
    <section aria-labelledby="rg-tips-h">
      <div className="rg-tips-head">
        <p className="th-kicker">Renting in Bangalore</p>
        <h2 className="rg-h2" id="rg-tips-h">What nobody tells you before you rent</h2>
      </div>
      <div className="rg-tips">
        {TIP_ORDER.map((k) => {
          const t = merged[k];
          const Icon = ICONS[k];
          const isOpen = open.has(k);
          return (
            <article key={k} className={`rg-tip${isOpen ? " is-open" : ""}`}>
              <button type="button" className="rg-tip-head" onClick={() => toggle(k)} aria-expanded={isOpen}>
                <span className="rg-tip-ic"><Icon size={21} /></span>
                <span className="rg-tip-t"><b>{t.title}</b><span>{t.short}</span></span>
                <ChevronDown className="rg-tip-chev" size={20} />
              </button>
              {isOpen && (
                <div className="rg-tip-body">
                  {k === "timing" && <Timeline />}
                  <Body text={t.body} />
                  {k === "budget" && <BudgetCalc />}
                  {k === "how" && brokers > 0 && <p className="rg-take"><b>{Number(brokers).toLocaleString("en-IN")} brokers</b> mapped so far — and counting.</p>}
                  {k === "visit" && <VisitList />}
                  {t.take && <p className="rg-take">{t.take}</p>}
                </div>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}
