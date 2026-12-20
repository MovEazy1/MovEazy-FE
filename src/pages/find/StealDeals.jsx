/**
 * moveazy.co.in/find/steal-deals — Steal Deals of the Week: the flats the
 * team picked for this Monday–Sunday (CRM → Deals), each with why it's a
 * steal. Filter by location and flat type (one or more of each); cheapest rent first. A flat rented
 * mid-week stays, marked rented.
 */
import { useEffect, useMemo, useState } from "react";
import { AreaChips, DealCard, FindShell, KindChips, useDealActions, useDealsCity } from "./findKit";
import { DAY_KINDS, dealAreas, fetchDealsFeed, filterDeals, weekLabel } from "../../lib/deals";

export default function StealDeals() {
  // Shown at once; the number is asked on the first open, ♥ or visit.
  const likes = useDealActions("steal");
  const [feed, setFeed] = useState(null);
  const [kinds, setKinds] = useState([]); // picked flat types; none = all
  const [areas, setAreas] = useState([]); // picked areas (areaKey); none = all
  // The city's own deals (shared links name it); again when it changes.
  const city = useDealsCity();
  useEffect(() => {
    setFeed(null);
    setAreas([]);
    fetchDealsFeed(city).then(setFeed, () => setFeed({ steal: [], weekStart: "", weekEnd: "" }));
  }, [city]);

  const all = useMemo(() => feed?.steal ?? [], [feed]);
  const counts = useMemo(() => {
    const here = filterDeals(all, { areas });
    const n = { all: here.length };
    for (const d of here) if (d.kind) n[d.kind] = (n[d.kind] || 0) + 1;
    return n;
  }, [all, areas]);
  const places = useMemo(() => dealAreas(all, kinds), [all, kinds]);
  // The picked areas and types (any of each), cheapest rent first; a flat without a rent last.
  const shown = useMemo(() => {
    const rent = (d) => Number(d.listing.monthlyRent) || Infinity;
    return filterDeals(all, { kinds, areas }).sort((a, b) => rent(a) - rent(b));
  }, [all, kinds, areas]);
  const filtered = kinds.length > 0 || areas.length > 0;
  const week = feed?.weekStart ? weekLabel(feed.weekStart, feed.weekEnd) : "";

  return (
    <FindShell kicker={week ? `This week · ${week}` : "This week"} title="Steal Deals of the Week"
      sub="Hand-picked flats priced below what's around them. New picks every Monday.">
      {likes.gate}
      {feed === null ? (
        <div className="fd-empty">Loading this week&apos;s deals…</div>
      ) : all.length === 0 ? (
        <div className="fd-empty"><b>This week&apos;s deals drop soon</b>Check back shortly, or build your free curated list meanwhile.</div>
      ) : (
        <>
          <AreaChips areas={places} value={areas} onChange={setAreas} />
          <KindChips kinds={DAY_KINDS} value={kinds} onChange={setKinds} counts={counts} />
          <p className="fd-sortnote">Cheapest rent first{filtered ? ` · ${shown.length} flat${shown.length === 1 ? "" : "s"}` : ""}</p>
          {shown.length === 0 ? (
            <div className="fd-empty">
              <b>No Steal Deals match both filters</b>
              <button type="button" className="fd-chip" onClick={() => { setKinds([]); setAreas([]); }}>Show all {all.length} deals</button>
            </div>
          ) : (
            <div className="fd-grid">
              {shown.map((d) => <DealCard key={d.listing.id} deal={d} label="Steal Deal of the Week" badge="Steal Deal" likes={likes} />)}
            </div>
          )}
        </>
      )}
    </FindShell>
  );
}
