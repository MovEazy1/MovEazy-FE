/**
 * moveazy.co.in/find — where "Find my home" lands (after the number): five ways
 * to find a flat.
 *
 *   1  Build my curated flat list — FREE (the AI chat → top matches, as before)
 *   2  Societies — partner-onboarded and researched ones, with filters (society_public.sql)
 *   3  Steal Deals of the Week — this week's dates
 *   4  Deal of the Day — one per flat type, ends at midnight
 *   5  Bangalore Rental Guide — /rental-guide (map: commutes, jams, metro, tips)
 *
 * Only browsing keeps a lead Probable.
 */
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, BookOpen, Flame, ListChecks, Map as MapIcon, Timer } from "lucide-react";
import { FindShell, useFindGate } from "./findKit";
import { DAY_KINDS, fetchDealsFeed, untilMidnightIst, weekLabel } from "../../lib/deals";
import { fetchLiveSocieties } from "../../lib/societyPartners";
import { cityLabel, useSiteCity } from "../../lib/cities";

export default function FindHub() {
  const navigate = useNavigate();
  const { allowed, gate } = useFindGate();
  const [feed, setFeed] = useState(null);
  const [societies, setSocieties] = useState(0);
  const [left, setLeft] = useState(() => untilMidnightIst());
  // This city's deals and societies (lib/cities.js), again when it changes.
  const { city, cities } = useSiteCity();
  const cityKey = cities.join(",");
  useEffect(() => { setSocieties(0); fetchLiveSocieties(null, null, cityKey.split(",")).then((r) => setSocieties(r.length), () => {}); }, [cityKey]);
  useEffect(() => { fetchDealsFeed(city).then(setFeed, () => setFeed({ steal: [], day: [] })); }, [city]);
  useEffect(() => { const t = setInterval(() => setLeft(untilMidnightIst()), 30000); return () => clearInterval(t); }, []);

  const steal = feed?.steal ?? [];
  const live = steal.filter((d) => !d.rented).length;
  const dayKinds = DAY_KINDS.filter((k) => (feed?.day ?? []).some((d) => d.kind === k.id));
  const week = feed?.weekStart ? weekLabel(feed.weekStart, feed.weekEnd) : "";

  return (
    <FindShell kicker="Find my home" title="How would you like to find your flat?" sub="Pick a way to start. Every flat is checked by MovEazy, and visits are free.">
      {gate}
      {allowed && (
        <div className="fh-grid">
          <button type="button" className="fh-card fh-card--hero" onClick={() => navigate("/?curate=1")}>
            <span className="fh-free">FREE</span>
            <div className="fh-card-head"><span className="fh-ic fh-ic--hero"><ListChecks size={26} /></span></div>
            <h2>Build my curated flat list</h2>
            <p>Tell us what you need — we hand-pick your best matches.</p>
            <span className="fh-cta fh-cta--mint">Start — it&apos;s free <ArrowRight size={18} /></span>
          </button>

          <button type="button" className="fh-card" onClick={() => navigate("/find/societies")}>
            <div className="fh-card-head"><span className="fh-ic"><MapIcon size={22} /></span>{societies > 0 && <span className="fh-tag">{societies} societies</span>}</div>
            <h2>Societies</h2>
            <p>Gated societies across {cityLabel(city)} — amenities, typical rents and what&apos;s nearby. Filter by what you need and your budget.</p>
            <span className="fh-cta">See the societies <ArrowRight size={17} /></span>
          </button>

          <button type="button" className="fh-card" onClick={() => navigate("/find/steal-deals")}>
            <div className="fh-card-head"><span className="fh-ic"><Flame size={22} /></span>{week && <span className="fh-tag">{week}</span>}</div>
            <h2>Steal Deals of the Week</h2>
            <p>{feed === null ? "Loading this week's picks…" : steal.length
              ? `${live} hand-picked flat${live === 1 ? "" : "s"} priced below what's around them.`
              : "This week's best-value flats drop soon."}</p>
            <span className="fh-cta">See the deals <ArrowRight size={17} /></span>
          </button>

          <button type="button" className="fh-card" onClick={() => navigate("/find/deal-of-the-day")}>
            <div className="fh-card-head"><span className="fh-ic"><Timer size={22} /></span><span className="fh-tag">Ends in {left}</span></div>
            <h2>Deal of the Day</h2>
            <p>{feed === null ? "Loading today's deals…" : dayKinds.length
              ? `Today's pick for ${dayKinds.map((k) => k.label).join(", ")}.`
              : "One standout flat for each type — every day."}</p>
            <span className="fh-cta">See today&apos;s deals <ArrowRight size={17} /></span>
          </button>

          <button type="button" className="fh-card" onClick={() => navigate("/rental-guide")}>
            <div className="fh-card-head"><span className="fh-ic"><BookOpen size={22} /></span><span className="fh-tag">New</span></div>
            <h2>Bangalore Rental Guide</h2>
            <p>Where to live for your office — office-hour jams, choke points, today&apos;s and upcoming metro, and what nobody tells you before you rent.</p>
            <span className="fh-cta">Open the guide <ArrowRight size={17} /></span>
          </button>
        </div>
      )}
      <style>{HUB_CSS}</style>
    </FindShell>
  );
}

const HUB_CSS = `
.fh-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 18px; }
.fh-card { position: relative; text-align: left; font: inherit; color: var(--ink); background: #fff; border: 1px solid var(--line); border-radius: 26px;
  padding: 24px 24px 22px; display: flex; flex-direction: column; gap: 10px; cursor: pointer; box-shadow: 0 10px 30px rgba(4,33,29,.06);
  transition: transform .15s ease, box-shadow .2s ease; overflow: hidden; }
.fh-card:hover { transform: translateY(-2px); box-shadow: 0 18px 40px rgba(4,33,29,.1); }
.fh-card h2 { margin: 6px 0 0; font-size: clamp(21px, 2vw, 26px); letter-spacing: -.02em; line-height: 1.15; font-weight: 800; }
.fh-card p { margin: 0; color: var(--dim); font-size: 15.5px; line-height: 1.5; }
.fh-card-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.fh-ic { width: 46px; height: 46px; border-radius: 14px; display: grid; place-items: center; background: #E4F6F1; color: #0E7C68; flex: none; }
.fh-tag { font-size: 13px; font-weight: 800; color: #0E5E50; background: #E4F6F1; padding: 6px 12px; border-radius: 999px; white-space: nowrap; }
.fh-cta { margin-top: auto; padding-top: 8px; display: inline-flex; align-items: center; gap: 8px; font-weight: 800; color: #0E7C68; font-size: 15.5px; }

.fh-card--hero { grid-column: 1 / -1; color: #F1F6F4; border: 0; padding: 32px 30px 28px;
  background: radial-gradient(80% 120% at 85% 10%, #0E5E50 0%, #063A33 45%, #04211D 100%); box-shadow: 0 22px 50px rgba(4,33,29,.28); }
.fh-card--hero h2 { font-size: clamp(26px, 3.2vw, 38px); color: #fff; }
.fh-card--hero p { color: #BFD6D0; font-size: 17px; max-width: 520px; }
.fh-ic--hero { background: rgba(94,234,212,.14); color: #5EEAD4; width: 54px; height: 54px; border-radius: 16px; }
.fh-free { position: absolute; top: 22px; right: -42px; transform: rotate(35deg); background: #FACC15; color: #1A1500; font-weight: 900; font-size: 15px;
  letter-spacing: .14em; padding: 8px 56px; box-shadow: 0 6px 16px rgba(0,0,0,.25); }
.fh-cta--mint { align-self: flex-start; background: #5EEAD4; color: #04211D; border-radius: 999px; padding: 14px 24px; margin-top: 10px; font-size: 16.5px;
  box-shadow: 0 14px 34px rgba(94,234,212,.3); }

.fh-asked { margin-top: auto; padding-top: 8px; display: inline-flex; align-items: center; gap: 7px; font-weight: 800; color: #0E7C68; font-size: 14.5px; }

@media (max-width: 760px) {
  .fh-grid { grid-template-columns: 1fr; }
  .fh-card--hero { padding: 26px 22px 24px; }
}
`;
