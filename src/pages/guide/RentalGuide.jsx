/**
 * moveazy.co.in/rental-guide (also /bangalore-rental-guide) — the map-first
 * renting guide. Open to everyone: the jam timer, the metro (today and
 * upcoming), societies, CRM standard rents, the commute finder for one or
 * more people and the tips. Only "Send me flats here" asks for a phone
 * number; it turns the visitor's lead Active (rental_guide.sql).
 *
 * Built city by city (lib/guide/cities.js): a city without its own guide yet
 * sees Bengaluru's, said so plainly.
 *
 * Speed: the page (band + step 1 + tips) is pre-built; Leaflet, the map data
 * and the team's settings load after it is on screen; the road network only
 * when someone starts the commute finder (in a worker).
 */
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Check, Pause, Play } from "lucide-react";
import MovEazyNav from "../../components/layout/MovEazyNav";
import RequirePhoneFirst from "../../components/RequirePhoneFirst";
import { LandingStyles } from "../landing/landingKit";
import { SITE_CSS, SiteFooter } from "../home/homeKit";
import { useAuth } from "../../context/AuthContext";
import { useSiteCity } from "../../lib/cities";
import { hasLeadPhone, leadSnapshot, saveLead } from "../../lib/leadIntake";
import { guideFor } from "../../lib/guide/cities";
import { fetchGuide, fetchGuideAreas, fetchGuideProfile, fetchGuideSocieties, saveGuideProfile, sendGuideFlats } from "../../lib/guide/guideApi";
import { biggestMoves, defaultLevels, weightsFromLevels } from "../../lib/guide/factors";
import { rankAreasFor, stretchOptions } from "../../lib/guide/rank";
import { mergeSettings } from "../../lib/guide/engine";
import { GROUPS, decodePlan, encodePlan, inrShort, newPerson, peopleFor, planSummary, ready, timeLabel } from "../../lib/guide/plan";
import { heatImage, useGuideEngine } from "./useGuideEngine";
import GuidePlanner from "./GuidePlanner";
import GuideTips, { tipContents } from "./GuideTips";
import GuideContents from "./GuideContents";
import { GUIDE_CSS } from "./guideCss";

const GuideMap = lazy(() => import("./GuideMap"));

const METRO_DATES = [["", "Metro today"], ["2027-06", "Mid 2027"], ["2028-03", "2028"]];
const LAYERS = [["jams", "Jams"], ["metro", "Metro"], ["societies", "Societies"], ["rents", "Rents"]];
const LENS_LEGEND = [["#16A34A", "Great"], ["#84CC16", "Good"], ["#EAB308", "OK"], ["#F97316", "Weak"], ["#DC2626", "Poor"]];
/** Colour the areas by… (the map's area lens). */
const LENSES = [["", "Areas: off"], ["match", "Areas: your fit"], ["society", "Areas: gated societies"], ["walk", "Areas: walkability"],
  ["cafes", "Areas: cafes"], ["traffic", "Areas: internal traffic"], ["rent", "Areas: rent"]];
const JAM_LEGEND = [["#16A34A", "Moving"], ["#EAB308", "Slow"], ["#F97316", "Crawling"], ["#DC2626", "Jammed"]];
const HEAT_LEGEND = [["#10B981", "Easy"], ["#84CC16", "Within limit"], ["#F59E0B", "Up to 25% over"], ["#F97316", "Up to 60% over"], ["#EF4444", "Far over"]];

/** The page's contents: the map first, then every section of the guide. */
const CONTENTS = [{ id: "rg-s-map", label: "Find your area" }, ...tipContents()];

const isPhone = () => typeof window !== "undefined" && window.innerWidth <= 980;

/** After the first paint, when the browser is idle. */
const later = (fn) => (typeof window !== "undefined" && "requestIdleCallback" in window ? window.requestIdleCallback(fn, { timeout: 400 }) : setTimeout(fn, 120));

/** The finder's five steps, the current one lit; a done step shows what was chosen (tap to go back). */
function Stepper({ step, maxStep, summaries, onStep }) {
  const items = ["What matters", "Who's moving", "Offices", "Flat & budget", "Best areas"];
  return (
    <ol className="rg-stepper rg-stepper--5" aria-label="Your progress">
      {items.map((label, i) => {
        const n = i + 1;
        const state = n === step ? "on" : n <= maxStep ? "done" : "next";
        return (
          <li key={n} className={`rg-stepper-i is-${state}`} aria-current={state === "on" ? "step" : undefined}>
            <button type="button" onClick={() => onStep(n)} disabled={state === "next"} title={summaries[i] || label}>
              <span className="rg-stepper-n">{state === "done" ? <Check size={13} /> : n}</span>
              <span className="rg-stepper-t"><b>{label}</b>{state === "done" && summaries[i] && <small>{summaries[i]}</small>}</span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

export default function RentalGuide() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const { city: siteCity } = useSiteCity();
  const forced = /bangalore-rental-guide/.test(location.pathname) ? "Bengaluru" : null;
  const { guide, fallback } = guideFor(forced || siteCity);

  const [base, setBase] = useState(null);
  const [shapes, setShapes] = useState(null);
  const [remote, setRemote] = useState(null); // { settings, rents } from the CRM
  const [societies, setSocieties] = useState([]);
  const [showMap, setShowMap] = useState(false);

  const [step, setStepRaw] = useState(1);
  const [maxStep, setMaxStep] = useState(1);
  const [levels, setLevels] = useState(() => defaultLevels());
  const [preset, setPreset] = useState(() => weightsFromLevels(defaultLevels()));
  const [weights, setWeights] = useState(() => weightsFromLevels(defaultLevels()));
  const [learnedMoves, setLearnedMoves] = useState([]);
  const [touched, setTouched] = useState(false);
  const [bhk, setBhk] = useState("2 BHK");
  const [budget, setBudget] = useState(0);
  const [lens, setLens] = useState("society");
  const [profiles, setProfiles] = useState(null);
  const [group, setGroup] = useState("");
  const [people, setPeople] = useState([]);
  const [picking, setPicking] = useState(null);
  const [result, setResult] = useState(null);
  const [heat, setHeat] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [focus, setFocus] = useState(null);
  const [hour, setHour] = useState(9.5);
  const [playing, setPlaying] = useState(false);
  const [when, setWhen] = useState("");
  const [layers, setLayers] = useState({ jams: true, metro: true, societies: true, rents: true });
  const [sharing, setSharing] = useState(false);
  const [shareMsg, setShareMsg] = useState("");
  const [gate, setGate] = useState(null);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const toolRef = useRef(null);
  const panelRef = useRef(null);

  useEffect(() => { document.title = `${guide.label} Rental Guide — where to live for your office | MovEazy`; }, [guide.label]);

  // The map and its data after the page is on screen.
  useEffect(() => {
    let live = true;
    later(() => {
      if (!live) return;
      setShowMap(true);
      guide.base().then((b) => live && setBase(b));
      guide.shapes().then((s) => live && setShapes(s));
      fetchGuide(guide.name).then((g) => live && setRemote(g), () => live && setRemote({ settings: {}, rents: [] }));
      fetchGuideSocieties(guide.name).then((s) => live && setSocieties(s), () => {});
      fetchGuideAreas(guide.name).then((a) => live && setProfiles(a?.length ? a : []), () => live && setProfiles([]));
    });
    return () => { live = false; };
  }, [guide]);

  const overrides = remote?.settings || null;
  const settings = useMemo(() => (base ? mergeSettings(base, overrides || {}) : null), [base, overrides]);
  const areas = useMemo(() => (profiles?.length ? profiles : guide.areas()), [guide, profiles]);
  const engine = useGuideEngine({ city: guide.name, base: remote && profiles ? base : null, overrides, areas });
  const labelOf = useCallback((k) => areas.find((a) => a.key === k)?.label || k, [areas]);

  // The visitor's saved priorities and plan (and what their likes have taught us since).
  const restored = useRef(false);
  useEffect(() => {
    let live = true;
    fetchGuideProfile().then((pr) => {
      if (!live || !pr || !pr.levels || !Object.keys(pr.levels).length) return;
      restored.current = true;
      setLevels(pr.levels);
      if (pr.preset && Object.keys(pr.preset).length) setPreset(pr.preset);
      if (pr.weights && Object.keys(pr.weights).length) setWeights(pr.weights);
      if (pr.learned > 0) setLearnedMoves(biggestMoves(pr.preset, pr.weights, 3));
      const plan = pr.plan || {};
      if (plan.bhk) setBhk(plan.bhk);
      if (plan.budget) setBudget(Number(plan.budget) || 0);
      if (!decodePlan(window.location.hash) && plan.group && Array.isArray(plan.people) && plan.people.length) {
        setGroup(plan.group);
        setPeople(plan.people.map((x) => newPerson(x.label || "Me", {
          office: Number.isFinite(x.lat) ? { label: x.office || "Office", lat: x.lat, lng: x.lng } : null,
          mode: x.mode || "car", reachBy: x.reachBy ?? 9.5, leaveAt: x.leaveAt ?? 18.5, limit: x.limit || 45, school: Boolean(x.school),
        })));
        setMaxStep(4);
      }
    }, () => {});
    return () => { live = false; };
  }, []);

  // A link to a section (#rg-s-agreement — or a tap on the contents before the app took over) lands on it.
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (!/^rg-s-[a-z]+$/.test(id)) return undefined;
    const t = setTimeout(() => document.getElementById(id)?.scrollIntoView({ block: "start" }), 350);
    return () => clearTimeout(t);
  }, []);

  // A shared link (#p=…) opens with its plan.
  useEffect(() => {
    const plan = decodePlan(window.location.hash);
    if (plan) { setGroup(plan.group); setPeople(plan.people); }
  }, []);

  const setStep = useCallback((n) => {
    setStepRaw(n);
    setMaxStep((m) => Math.max(m, n));
    if (!isPhone()) panelRef.current?.scrollTo({ top: 0, behavior: "smooth" });
    else setTimeout(() => toolRef.current?.querySelector(n === 5 ? ".rg-rest" : ".rg-start")?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
  }, []);
  const onLevel = (k, v) => {
    const next = { ...levels, [k]: v };
    const w = weightsFromLevels(next);
    setLevels(next);
    setPreset(w);
    setWeights(w);
    setLearnedMoves([]);
    setTouched(true);
  };
  const onWeights = (w) => { setWeights(w); setTouched(true); };

  const run = useCallback(async (list = people, w = when) => {
    if (!list.length || !list.every(ready)) return;
    setBusy(true);
    setError("");
    try {
      const payload = list.map((p) => ({ lat: p.office.lat, lng: p.office.lng, mode: p.mode, reachBy: p.reachBy, leaveAt: p.leaveAt, limit: p.limit }));
      const r = await engine.compute(payload, w, group === "flatmates" && list.length > 1);
      setResult({ ranked: r.ranked, minsByKey: r.minsByKey, split: r.split, cells: r.cells.map((c) => c.worst) });
      setFocus(null);
      setLens("match");
      setTouched(true);
      setStepRaw(5);
      setMaxStep(5);
      if (isPhone()) setTimeout(() => toolRef.current?.querySelector(".rg-mapcol")?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
      else panelRef.current?.scrollTo({ top: 0, behavior: "smooth" });
    } catch (e) {
      setError(e?.message || "Couldn't work that out. Please try again.");
    } finally {
      setBusy(false);
    }
  }, [engine, people, when, group]);

  // Every area for this person, by everything they weighed; and the stretches worth making.
  const ranked = useMemo(() => (result?.minsByKey ? rankAreasFor({
    areas, minsByKey: result.minsByKey, people, weights, levels, rents: remote?.rents || [], bhk, budget, metro: settings?.metro, when,
  }) : null), [result, areas, people, weights, levels, remote, bhk, budget, settings, when]);
  const stretch = useMemo(() => (ranked ? stretchOptions(ranked, { people, budget, levels }) : []), [ranked, people, budget, levels]);
  const applyStretch = (st) => {
    if (st.extraMin) setPeople((list) => list.map((p) => ({ ...p, limit: Math.min(180, p.limit + st.extraMin) })));
    if (st.extraRent) setBudget((b) => b + st.extraRent);
    setFocus(st.area);
  };
  const focusArea = (k) => {
    const a = (ranked || areas).find((x) => x.key === k);
    if (a) setFocus(a);
  };

  // What we keep for the team (and the person's next visit): saved a moment after each change.
  useEffect(() => {
    if (!touched && !restored.current) return undefined;
    if (!touched) return undefined;
    const t = setTimeout(() => {
      saveGuideProfile({
        city: guide.name, levels, preset, weights,
        plan: {
          group, bhk, budget,
          people: people.map((x) => ({ label: x.label, office: x.office?.label || "", lat: x.office?.lat ?? null, lng: x.office?.lng ?? null,
            mode: x.mode, reachBy: x.reachBy, leaveAt: x.leaveAt, limit: x.limit, school: Boolean(x.school) })),
        },
        results: (ranked || []).slice(0, 5).map((a) => ({ key: a.key, label: a.label, score: a.match.score, mins: (a.mins || []).map((m) => Math.round(m.worst)) })),
      }).catch(() => {});
    }, 1200);
    return () => clearTimeout(t);
  }, [touched, guide.name, levels, preset, weights, group, bhk, budget, people, ranked]);

  // A shared plan computes as soon as the engine can.
  const autoRan = useRef(false);
  useEffect(() => {
    if (autoRan.current || !remote || !base || !people.length || !people.every(ready) || result) return;
    if (!decodePlan(window.location.hash)) return;
    autoRan.current = true;
    run();
  }, [remote, base, people, result, run]);

  // The wash follows the result (and the grid, once known).
  useEffect(() => {
    setHeat(result && engine.grid ? heatImage(engine.grid, result.cells, people.map((p) => p.limit)) : "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result, engine.grid, people.map((p) => p.limit).join(",")]);

  // The metro date changes a metro rider's answer: work it out again.
  const lastWhen = useRef(when);
  useEffect(() => {
    if (lastWhen.current === when) return;
    lastWhen.current = when;
    if (result && people.some((p) => p.mode === "metro")) run(people, when);
  }, [when, result, people, run]);

  // The jam timer plays through the day.
  useEffect(() => {
    if (!playing) return undefined;
    const t = setInterval(() => setHour((h) => (h >= 23 ? 7 : h + 0.5)), 450);
    return () => clearInterval(t);
  }, [playing]);

  const chooseGroup = (g) => {
    if (g !== group) {
      setGroup(g);
      setPeople(peopleFor(g));
      setResult(null);
      setSent(false);
      if (g === "family" && (levels.schools ?? 0) === 0) onLevel("schools", 2);
    }
    engine.start();
    setTouched(true);
    setStep(3);
  };
  const changePeople = (list) => { setPeople(list); setResult(null); setSent(false); setTouched(true); };
  const startPick = (id) => {
    setPicking((cur) => (cur === id ? null : id));
    toolRef.current?.querySelector(".rg-mapcol")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const onPick = (lat, lng) => {
    if (!picking) return;
    setPeople((list) => list.map((p) => (p.id === picking ? { ...p, office: { label: `Pinned spot (${lat.toFixed(4)}, ${lng.toFixed(4)})`, lat, lng } } : p)));
    setPicking(null);
    setResult(null);
  };

  const shareUrl = () => `${window.location.origin}/rental-guide#${encodePlan({ group, people })}`;
  const share = async () => {
    setSharing(true);
    setShareMsg("");
    try {
      const { drawShareCard, shareCard } = await import("./shareCard");
      const url = shareUrl();
      const blob = await drawShareCard({
        cityLabel: guide.label, heat, grid: engine.grid, metro: settings?.metro, when, people, ranked, url,
        shapes, roads: settings?.roads, chokes: settings?.chokes, hour,
      });
      const how = await shareCard(blob, { url, text: `Where we should live in ${guide.label} for our offices — made with MovEazy's rental guide:` });
      if (how === "saved") setShareMsg("Saved the picture and copied your link — paste it anywhere.");
    } catch {
      setShareMsg("Couldn't make the picture — copy the page link instead.");
    } finally {
      setSharing(false);
    }
  };

  const doSend = async (req) => {
    setSending(true);
    try {
      const prev = leadSnapshot().prefs || {};
      const first = people.find((p) => !p.school && p.office);
      await saveLead({ prefs: { ...prev, city: guide.name, localities: req.areas, flatTypes: [req.bhk], ...(req.budget ? { budgetMax: req.budget } : {}), ...(first ? { office: first.office } : {}) } });
      const summary = planSummary({ areas: req.areas, bhk: req.bhk, budget: req.budget, people });
      await sendGuideFlats({
        summary, city: guide.name, areas: req.areas, bhk: req.bhk, budget: req.budget || null,
        people: people.filter(ready).map((p) => ({ label: p.label, office: p.office.label, lat: p.office.lat, lng: p.office.lng, mode: p.mode, reachBy: p.reachBy, leaveAt: p.leaveAt, limit: p.limit })),
      });
      setSent(true);
    } catch {
      setError("Couldn't send that — please try again.");
    } finally {
      setSending(false);
    }
  };
  const send = (req) => {
    if (user || hasLeadPhone()) doSend(req);
    else setGate(req);
  };

  const ready2 = Boolean(settings && shapes);
  const offices = people.filter((x) => x.office).length;
  const summaries = [
    `${Object.values(levels).filter((v) => v === 3).length} must-have${Object.values(levels).filter((v) => v === 3).length === 1 ? "" : "s"}`,
    group ? GROUPS.find((g) => g.id === group)?.label : "",
    offices ? `${offices} set` : "",
    [bhk, budget ? inrShort(budget) : ""].filter(Boolean).join(" · "),
    ranked?.[0] ? `#1 ${ranked[0].label}` : "",
  ];
  /** Back to any step already reached, or on to the next one. */
  const goStep = (n) => {
    if (n === 5 && !result) return;
    if (n <= maxStep || n === step + 1) setStep(n);
  };
  return (
    <div className="lp lp--tenant th fd">
      <LandingStyles />
      <style>{SITE_CSS + GUIDE_CSS}</style>
      <MovEazyNav active="guide" transparentAtTop onFindFlat={() => navigate("/find")} />
      <header className="rg-band rg-hero">
        <div className="rg-wrap rg-band-in">
          <p className="rg-kicker">{guide.label} Rental Guide</p>
          <h1 className="rg-h1">Find <em>where to live</em> in {guide.label} — before you find the flat.</h1>
          <p className="rg-sub">Tell us what matters to you and where you work. We map every area's gated societies, walkability, cafes and internal traffic, every office-hour jam and choke point, and the metro (today's and the ones coming) — and rank the areas that fit you, your partner or your flatmates.</p>
          <ul className="rg-facts">
            <li>Gated societies</li><li>Walkability &amp; cafes</li><li>Internal traffic</li><li>Office-hour jams</li><li>Metro today &amp; upcoming</li><li>Free · no sign-up</li>
          </ul>
          {fallback && <p className="rg-fallback">The guide for {siteCity} is coming soon — here's {guide.label}'s.</p>}
        </div>
      </header>

      <main className="rg-wrap rg-main">
        {/* There is more than the map: the contents, as chips on a phone and a rail on a laptop. */}
        <GuideContents variant="bar" items={CONTENTS} />
        <div className="rg-page">
          <aside className="rg-railcol"><GuideContents items={CONTENTS} /></aside>
          <div className="rg-content">
            {/* The area finder: its own block, the questions in a dark panel, the map filling the rest (not a <section>: the pre-built copy keeps it). */}
            <div className="rg-finder" id="rg-s-map" ref={toolRef} role="region" aria-labelledby="rg-finder-h">
              <div className="rg-finder-head">
                <p className="rg-finder-kicker">5 quick steps · free</p>
                <h2 className="rg-finder-h" id="rg-finder-h">Help me finalize a perfect area for my stay</h2>
                <p className="rg-finder-sub">Not everything is commute. Tell us what matters — societies, cafes, walkability, traffic, rent — who's moving and where you work. We weigh it all, rank the areas that fit and tell you where a small stretch gets you more.</p>
              </div>
              <div className="rg-tool">
                <div className="rg-panel" ref={panelRef}>
                  <Stepper step={step} maxStep={maxStep} summaries={summaries} onStep={goStep} />
                  <div className="rg-start">
                    <GuidePlanner part="start" step={step} group={group} people={people} offices={base?.offices || []} levels={levels} weights={weights} preset={preset}
                    learnedMoves={learnedMoves} bhk={bhk} budget={budget} ranked={ranked} stretch={stretch} split={result?.split}
                    busy={busy} loading={!remote || !base || !profiles} error={error || engine.failed} focusKey={focus?.key} labelOf={labelOf}
                    picking={picking} sent={sent} sending={sending}
                    onLevel={onLevel} onWeights={onWeights} onStep={goStep} onGroup={chooseGroup} onPeople={changePeople} onPickOnMap={startPick}
                    onBhk={(v) => { setBhk(v); setTouched(true); }} onBudget={(v) => { setBudget(v); setTouched(true); }}
                    onShow={() => { engine.start(); run(); }} onFocus={setFocus} onArea={focusArea} onStretch={applyStretch}
                    onShare={share} sharing={sharing} onSend={send} />
                  </div>
                  <div className="rg-rest">
                    <GuidePlanner part="rest" step={step} group={group} people={people} offices={base?.offices || []} levels={levels} weights={weights} preset={preset}
                    learnedMoves={learnedMoves} bhk={bhk} budget={budget} ranked={ranked} stretch={stretch} split={result?.split}
                    busy={busy} loading={!remote || !base || !profiles} error={error || engine.failed} focusKey={focus?.key} labelOf={labelOf}
                    picking={picking} sent={sent} sending={sending}
                    onLevel={onLevel} onWeights={onWeights} onStep={goStep} onGroup={chooseGroup} onPeople={changePeople} onPickOnMap={startPick}
                    onBhk={(v) => { setBhk(v); setTouched(true); }} onBudget={(v) => { setBudget(v); setTouched(true); }}
                    onShow={() => { engine.start(); run(); }} onFocus={setFocus} onArea={focusArea} onStretch={applyStretch}
                    onShare={share} sharing={sharing} onSend={send} />
                    {shareMsg && <p className="rg-note rg-note--panel" role="status">{shareMsg}</p>}
                  </div>
                </div>

                <div className="rg-mapcol">
                  <div className="rg-controls">
                    <div className="rg-clock">
                      <button type="button" className="rg-play" onClick={() => setPlaying((p) => !p)} aria-label={playing ? "Pause the jam timer" : "Play the jam timer"}>
                        {playing ? <Pause size={17} /> : <Play size={17} />}
                      </button>
                      <b>Weekday {timeLabel(hour)}</b>
                      <input type="range" min={7} max={23} step={0.5} value={hour} onChange={(e) => { setPlaying(false); setHour(Number(e.target.value)); }} aria-label="Time of day for the jams" />
                    </div>
                    <div className="rg-chips" role="group" aria-label="Metro as of">
                      {METRO_DATES.map(([v, l]) => <button type="button" key={l} className={`rg-chip${when === v ? " is-on" : ""}`} aria-pressed={when === v} onClick={() => setWhen(v)}>{l}</button>)}
                    </div>
                    <select className="rg-lens" value={lens} onChange={(e) => setLens(e.target.value)} aria-label="Colour the areas by">
                      {LENSES.filter(([v]) => v !== "match" || ranked).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                    </select>
                    <div className="rg-chips" role="group" aria-label="Show on the map">
                      {LAYERS.map(([k, l]) => <button type="button" key={k} className={`rg-chip rg-chip--soft${layers[k] ? " is-on" : ""}`} aria-pressed={layers[k]} onClick={() => setLayers((st) => ({ ...st, [k]: !st[k] }))}>{l}</button>)}
                    </div>
                  </div>
                  <div className="rg-mapbox">
                    {picking && (
                      <div className="rg-pickbar">Tap where {people.find((p) => p.id === picking)?.label || "you"} work{people.find((p) => p.id === picking)?.label === "Me" ? "" : "s"}
                        <button type="button" onClick={() => setPicking(null)}>Cancel</button></div>
                    )}
                    {showMap && ready2 ? (
                      <Suspense fallback={<div className="rg-mapwait">Loading the map…</div>}>
                        <GuideMap guide={guide} settings={settings} shapes={shapes} hour={hour} when={when} layers={layers} societies={societies}
                          rents={remote?.rents || []} areas={areas} heat={heat} grid={engine.grid} people={people} ranked={ranked?.slice(0, 5)}
                          focus={focus} picking={picking} onPick={onPick} lens={lens} lensAreas={ranked || areas} levels={levels} bhk={bhk}
                          labelOf={labelOf} onArea={focusArea} />
                      </Suspense>
                    ) : <div className="rg-mapwait">Loading the map…</div>}
                  </div>
                  <div className="rg-legend">
                    {lens && <span className="rg-legend-h">{LENSES.find(([v]) => v === lens)?.[1]}:</span>}
                    {lens && LENS_LEGEND.map(([c, l]) => <span key={`l-${l}`}><i className="sq" style={{ background: c, opacity: 0.75 }} />{l}</span>)}
                    {!lens && (heat ? HEAT_LEGEND : JAM_LEGEND).map(([c, l]) => <span key={l}><i className={heat ? "sq" : ""} style={{ background: c }} />{l}</span>)}
                    <span><i className="sq" style={{ background: "#DC2626", borderRadius: 99 }} />Choke point jammed</span>
                    <span><i style={{ background: "repeating-linear-gradient(90deg,#2563EB 0 4px,transparent 4px 9px)" }} />Metro coming</span>
                  </div>
                </div>
              </div>
              <p className="rg-note rg-finder-note">Typical weekday times from our own road model (OpenStreetMap roads, tuned by our team) — not live traffic. Each area's "Check on Google Maps" opens the live route.</p>
            </div>

            <GuideTips tips={overrides?.tips} brokers={Number(overrides?.brokers) || 0} />
          </div>
        </div>
      </main>

      <RequirePhoneFirst open={Boolean(gate)} onClose={() => setGate(null)}
        onDone={() => { const req = gate; setGate(null); if (req) doSend(req); }} />
      <SiteFooter onFind={() => navigate("/find")} onList={() => navigate("/list-my-flat")} />
    </div>
  );
}
