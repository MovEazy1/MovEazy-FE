/**
 * The renting guide under the map: one open article, a section per topic,
 * each with its picture or tool beside the words on a laptop (the rent
 * timeline, the brokerage budget calculator, the visit checklist, the rent
 * agreement at a glance). The contents rail (GuideContents) jumps between them.
 *
 * The words are the team's to change (CRM → Rental guide → Words: a blank
 * line starts a new paragraph, "- " starts a list point); the pictures and
 * tools are built in.
 */
import { useMemo, useState } from "react";
import { ArrowRight, BadgeCheck, CalendarClock, ClipboardCheck, Droplets, FileSignature, Scale, TrendingUp, Wallet } from "lucide-react";
import { brokerageBudget, inr } from "../../lib/guide/plan";

/** The sections' default words. `nav` is the contents label, `short` the line under the title. */
export const TIP_DEFAULTS = {
  timing: {
    nav: "Timing & rent",
    title: "Timing decides your rent",
    short: "Why ready-to-move flats are cheaper",
    body: `While the old tenant is still living there and the move-in date is weeks away, owners usually ask the current rent plus 10–15%.

That margin shrinks as the vacating day comes closer. On the day the flat is vacated, rents usually settle around the old rent plus about 5%, after a little negotiation.

Once the flat is lying empty, every day costs the owner — and the price keeps getting softer.`,
    take: "Always look at flats that are ready for immediate move-in. Book early for a later date and you'll usually pay more.",
  },
  demand: {
    nav: "Demand & supply",
    title: "It's demand and supply",
    short: "Why good flats go in days",
    body: `Rent in Bangalore is pure demand and supply. Areas next to the big tech parks have far more people looking than flats free, so the good ones go in days and owners don't need to bargain.

A flat that's free right now has to be filled now; a flat free in six weeks has time on its side. The same flat can cost you very different amounts depending on when you look and how fast you decide.`,
    take: "Shortlist fast, visit the same day, and decide when the numbers work.",
  },
  budget: {
    nav: "Broker or not? Your budget",
    title: "Broker or not? Do the maths",
    short: "Your real budget, over your whole stay",
    body: `Don't fixate on "broker" or "without broker". What matters is what you pay over your whole stay.

Put in how long you'll stay and the most you'd pay for a flat without brokerage. The calculator shows the most rent worth paying for a flat with brokerage — anything up to that costs you the same or less over your stay.

We did exactly this across the flats we track: flats through brokers usually gave better value for the money.`,
    take: "Explore every option in your budget, with brokerage and without, and compare the total.",
  },
  ownerpays: {
    nav: "'Owner-pays' websites",
    title: "Why rents look higher on 'owner-pays' websites",
    short: "The fee you can't see is still in your rent",
    body: `Some websites don't charge tenants. They charge the owners instead.

Owners don't swallow that cost — they push the rent up to make up for it. So you pay it every single month for your whole stay, and again when the rent is raised at renewal.`,
    take: "A lower one-time fee can cost more than a higher rent. Always compare the total for your stay.",
  },
  how: {
    nav: "How MovEazy works",
    title: "How MovEazy works",
    short: "We're mapping every broker in Bangalore",
    body: `Brokers hold the best on-ground inventory in Bangalore. Most good flats — especially the ready-to-move ones — reach a local broker long before they show up online.

So we're mapping every broker in the city and bringing their flats to you in one place: checked by our team, with same-day visits.`,
    take: "Tell us where you work and what you need — we bring you flats from every broker in your best areas.",
  },
  checks: {
    nav: "Water, power & society",
    title: "Water, power & society checks",
    short: "The things you find out only after moving in",
    body: `- Water: Cauvery supply, or borewell and tankers? Ask how much the society spends on tankers in summer.
- Power backup: the whole flat, or only lifts and common areas?
- Maintenance: how much a month, and does the owner or the tenant pay it?
- Society rules: bachelors, pets, non-veg food, visitors after 10 pm, moving-in fees.
- Parking: a covered slot of your own, or first come first served?`,
    take: "Ask the society office, not only the owner.",
  },
  visit: {
    nav: "Visit checklist",
    title: "Visit checklist",
    short: "Tick these off on every visit",
    body: "Take this with you. Tick each one off in the flat — it takes five minutes and saves months of regret.",
    take: "",
  },
  agreement: {
    nav: "Rent agreement & deposit",
    title: "Rent agreement & security deposit",
    short: "The standard terms in Bangalore — and what to get in writing",
    body: `- Security deposit: usually 3–6 months' rent in Bangalore. It's negotiable — pay it by bank transfer, get a receipt, and write the exact amount in the agreement.
- Deposit refund: write when it comes back (ideally the day you hand over the keys) and that only unpaid dues and damage backed by bills can be taken from it.
- Painting and cleaning: owners usually take a fixed amount when you leave, often up to a month's rent. Agree the number before you sign, not when you move out.
- 11-month agreement: most Bangalore agreements are for 11 months on e-stamp paper, because a lease over a year has to be registered. The stamp duty for 11 months is small.
- Rent and yearly hike: the rent, the due date, and the renewal hike (5–10% a year is common) — all in writing.
- Lock-in and notice: a lock-in of up to 6 months is common, then 1–2 months' notice from either side. Check what you owe if you leave during the lock-in.
- Maintenance and bills: who pays the society maintenance, and the electricity (BESCOM) and water bills. Note the meter readings on move-in day.
- Inventory: list every fitting and appliance, with photos of the flat's condition, signed by both of you.
- Owner check: see the owner's ID and proof of ownership (tax receipt or sale deed), or a power of attorney if someone signs for them.
- Police verification: many societies ask for the tenant's police verification — it can be done online.`,
    take: "If it isn't written in the agreement, it wasn't agreed.",
  },
};

/** The order on the page: the rent agreement and deposit at the bottom. */
export const TIP_ORDER = ["timing", "demand", "budget", "ownerpays", "how", "checks", "visit", "agreement"];
const ICONS = { timing: CalendarClock, demand: TrendingUp, budget: Wallet, ownerpays: Scale, how: BadgeCheck, checks: Droplets, visit: ClipboardCheck, agreement: FileSignature };
export const sectionId = (k) => `rg-s-${k}`;

const VISIT_ITEMS = [
  "Damp or seepage on walls and ceilings", "Sunlight and air in every room", "Water pressure in every tap and shower",
  "Mobile network and broadband in the flat", "Your parking slot", "Power backup — what it covers",
  "Lift and stairs", "Noise — main road, construction, bars", "Kitchen: exhaust, gas line, storage",
  "Wardrobes, fittings and flooring", "Security, CCTV and the gate", "The street after dark",
];

/** The agreement at a glance (beside the points). */
const AT_A_GLANCE = [
  ["Security deposit", "3–6 months' rent"],
  ["Agreement", "11 months, e-stamp"],
  ["Yearly hike", "5–10%"],
  ["Lock-in", "Up to 6 months"],
  ["Notice", "1–2 months"],
  ["Painting on exit", "Agree upfront"],
];

/** "- a\n- b" → list, blank line → paragraph. */
function Body({ text }) {
  const blocks = String(text || "").split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
  return blocks.map((b, i) => {
    const lines = b.split("\n").map((l) => l.trim()).filter(Boolean);
    if (lines.every((l) => l.startsWith("- "))) {
      return (
        <ul key={i} className="rg-points">
          {lines.map((l, j) => {
            const t = l.slice(2);
            const m = /^([^:]{2,40}):\s+(.*)$/.exec(t);
            return <li key={j}>{m ? <><b>{m[1]}:</b> {m[2]}</> : t}</li>;
          })}
        </ul>
      );
    }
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
      <text x="20" y="112" fontSize="12" fill="#5C6B67" fontWeight="700">old tenant's rent</text>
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
      <p className="rg-side-kicker">Budget calculator</p>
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
    <div className="rg-side-card">
      <p className="rg-side-kicker">Tick as you go · {done.size}/{VISIT_ITEMS.length}</p>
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
    </div>
  );
}

function AgreementGlance() {
  return (
    <div className="rg-side-card">
      <p className="rg-side-kicker">Bangalore at a glance</p>
      <dl className="rg-glance">
        {AT_A_GLANCE.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
      </dl>
      <a className="rg-go rg-go--mint" href="/rent" style={{ textDecoration: "none", marginTop: 14 }}>
        Get your rent agreement done <ArrowRight size={18} />
      </a>
      <p className="rg-note" style={{ marginTop: 8 }}>Stamped and e-signed by owner and tenant — with MovEazy.</p>
    </div>
  );
}

/** What sits beside a section's words on a laptop (below them on a phone). */
const SIDE = { timing: () => <div className="rg-side-card"><Timeline /></div>, budget: BudgetCalc, visit: VisitList, agreement: AgreementGlance };

/** The article's entries for the contents rail and chip bar. */
export const tipContents = () => TIP_ORDER.map((k) => ({ id: sectionId(k), label: TIP_DEFAULTS[k].nav }));

export default function GuideTips({ tips = {}, brokers = 0 }) {
  const merged = useMemo(() => Object.fromEntries(TIP_ORDER.map((k) => [k, { ...TIP_DEFAULTS[k], ...(tips?.[k] || {}) }])), [tips]);
  return (
    <div className="rg-article" aria-labelledby="rg-tips-h">
      <div className="rg-tips-head">
        <p className="th-kicker">Renting in Bangalore</p>
        <h2 className="rg-h2" id="rg-tips-h">What nobody tells you before you rent</h2>
      </div>
      {TIP_ORDER.map((k, i) => {
        const t = merged[k];
        const Icon = ICONS[k];
        const Side = SIDE[k];
        return (
          <section key={k} id={sectionId(k)} className={`rg-sec${Side ? " has-side" : ""}`} aria-labelledby={`${sectionId(k)}-h`}>
            <header className="rg-sec-head">
              <span className="rg-tip-ic"><Icon size={21} /></span>
              <div>
                <p className="rg-sec-num">{String(i + 1).padStart(2, "0")}</p>
                <h3 id={`${sectionId(k)}-h`}>{t.title}</h3>
                <p className="rg-sec-short">{t.short}</p>
              </div>
            </header>
            <div className="rg-sec-body">
              <div className="rg-sec-text">
                <Body text={t.body} />
                {k === "how" && brokers > 0 && <p className="rg-take"><b>{Number(brokers).toLocaleString("en-IN")} brokers</b> mapped so far — and counting.</p>}
                {t.take && <p className="rg-take">{t.take}</p>}
              </div>
              {Side && <div className="rg-sec-side"><Side /></div>}
            </div>
          </section>
        );
      })}
    </div>
  );
}
