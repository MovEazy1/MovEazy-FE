/**
 * The rental guide's five steps: what matters to you (weightage) → who's
 * moving → where each of you works (and when, how, how long a ride is OK) →
 * your flat type and budget → your best areas, ranked by all of it, with
 * "worth a stretch" areas and "Send me flats here" (the only step that asks
 * for a phone number).
 */
import { useEffect, useRef, useState } from "react";
import { ArrowRight, Bike, Briefcase, Bus, Car, Check, Heart, Loader2, MapPin, Plus, Search, Send, Share2, TrainFront, User, Users, X } from "lucide-react";
import { searchPlaces } from "../../lib/geocode";
import {
  GROUPS, MAX_FLATMATES, MODE_LABELS, PERSON_COLORS, TIMES, googleMapsLink, inr, inrShort, minutesLabel, newPerson, ready, schoolTrip,
} from "../../lib/guide/plan";
import { factorLabel } from "../../lib/guide/factors";
import { highlights } from "../../lib/guide/rank";
import { TopPicks, WeightsRow } from "./GuidePriorities";
import { AreaFacts, rentLine } from "./GuideAreaCard";

const GROUP_ICONS = { solo: User, family: Heart, flatmates: Users };
const MODE_ICONS = { car: Car, bike: Bike, metro: TrainFront, shuttle: Bus };
const BHKS = [["1 RK"], ["1 BHK"], ["2 BHK"], ["3 BHK"], ["4 BHK"]];

function OfficePicker({ person, offices, onPick, onPickOnMap, picking }) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState([]);
  const [busy, setBusy] = useState(false);
  const [more, setMore] = useState(false);
  const abort = useRef(null);
  useEffect(() => {
    const query = q.trim();
    if (query.length < 3) { setHits([]); setBusy(false); return undefined; }
    setBusy(true);
    const t = setTimeout(async () => {
      abort.current?.abort();
      const ctrl = new AbortController();
      abort.current = ctrl;
      try {
        const res = await searchPlaces(query, { signal: ctrl.signal, city: "Bengaluru" });
        if (!ctrl.signal.aborted) setHits(res);
      } catch { /* typed again */ }
      if (!ctrl.signal.aborted) setBusy(false);
    }, 320);
    return () => clearTimeout(t);
  }, [q]);

  if (person.office) {
    return (
      <div className="rg-picked">
        <MapPin size={16} /> <span>{person.office.label}</span>
        <button type="button" className="rg-link" onClick={() => onPick(null)}>Change</button>
      </div>
    );
  }
  const chips = more ? offices : offices.slice(0, 8);
  return (
    <div style={{ display: "grid", gap: 8 }}>
      <div className="rg-search">
        <Search size={16} />
        <input className="rg-input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Office, tech park or area" aria-label={`${person.label}'s office`} />
        {(hits.length > 0 || busy) && (
          <div className="rg-drop" role="listbox">
            {busy && !hits.length && <button type="button" disabled>Searching…</button>}
            {hits.map((h) => (
              <button type="button" key={h.id || `${h.lat},${h.lng}`} onClick={() => { onPick({ label: h.primary || h.label, lat: h.lat, lng: h.lng }); setQ(""); setHits([]); }}>
                {h.primary}<small>{h.secondary}</small>
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="rg-chips">
        {chips.map((o) => (
          <button type="button" key={o.name} className="rg-chip rg-chip--soft" onClick={() => onPick({ label: o.name, lat: o.lat, lng: o.lng })}>{o.name}</button>
        ))}
        {!more && offices.length > 8 && <button type="button" className="rg-chip" onClick={() => setMore(true)}>More…</button>}
      </div>
      <button type="button" className="rg-link" style={{ justifySelf: "start" }} onClick={onPickOnMap}>
        {picking ? "Tap the map where you work…" : "Or tap it on the map"}
      </button>
    </div>
  );
}

function PersonCard({ person, index, offices, canRemove, onChange, onRemove, onPickOnMap, picking }) {
  const set = (patch) => onChange({ ...person, ...patch });
  return (
    <div className="rg-person">
      <div className="rg-person-head">
        <span className="rg-dot" style={{ background: PERSON_COLORS[index % PERSON_COLORS.length] }} />
        <input className="rg-name" value={person.label} maxLength={24} onChange={(e) => set({ label: e.target.value })} aria-label="Name" />
        {canRemove && <button type="button" className="rg-x" onClick={onRemove} aria-label={`Remove ${person.label}`}><X size={15} /></button>}
      </div>
      <div>
        <p className="rg-label">{person.school ? "School" : "Office"}</p>
        <OfficePicker person={person} offices={person.school ? [] : offices} onPick={(office) => set({ office })} onPickOnMap={onPickOnMap} picking={picking} />
      </div>
      <div>
        <p className="rg-label">Travel by</p>
        <div className="rg-chips">
          {Object.entries(MODE_LABELS).map(([id, label]) => {
            const Icon = MODE_ICONS[id];
            return (
              <button type="button" key={id} className={`rg-chip${person.mode === id ? " is-on" : ""}`} aria-pressed={person.mode === id} onClick={() => set({ mode: id })}>
                <Icon size={14} style={{ verticalAlign: "-2px", marginRight: 5 }} />{label}
              </button>
            );
          })}
        </div>
      </div>
      <div className="rg-row2">
        <label>
          <span className="rg-label" style={{ display: "block" }}>Reach by</span>
          <select className="rg-select" value={person.reachBy} onChange={(e) => set({ reachBy: Number(e.target.value) })}>
            {TIMES.map(([h, l]) => <option key={h} value={h}>{l}</option>)}
          </select>
        </label>
        <label>
          <span className="rg-label" style={{ display: "block" }}>Leave at</span>
          <select className="rg-select" value={person.leaveAt} onChange={(e) => set({ leaveAt: Number(e.target.value) })}>
            {TIMES.map(([h, l]) => <option key={h} value={h}>{l}</option>)}
          </select>
        </label>
      </div>
      <div>
        <p className="rg-label">Longest ride you're OK with (one way)</p>
        <div className="rg-range">
          <input type="range" min={15} max={120} step={5} value={person.limit} onChange={(e) => set({ limit: Number(e.target.value) })} aria-label="Longest ride" />
          <b>{minutesLabel(person.limit)}</b>
        </div>
      </div>
    </div>
  );
}

function AreaCard({ area, rank, people, bhk, weights, levels, labelOf, active, onFocus, onArea }) {
  const over = (area.mins || []).map((m, k) => (Number.isFinite(m.worst) ? m.worst - people[k].limit : Infinity));
  const hl = highlights(area, weights, levels);
  return (
    <div className={`rg-area${active ? " is-on" : ""}`} data-area={area.key}>
      <button type="button" className="rg-area-btn" onClick={onFocus} aria-expanded={active}>
        <div className="rg-area-top">
          <span className="rg-rank">{rank}</span>
          <span className="rg-area-name">{area.label}</span>
          <span className="rg-match" title="How well it fits what matters to you">{area.match.score}% fit</span>
        </div>
        {area.rent && <p className="rg-rentline">{rentLine(area.rent, bhk)}</p>}
        <div className="rg-mins">
          {(area.mins || []).map((m, k) => (
            <span key={k} className={`rg-min ${over[k] <= 0 ? "is-ok" : "is-over"}`} title={`Morning ${minutesLabel(m.am)} · Evening ${minutesLabel(m.pm)}`}>
              <span className="rg-dot" style={{ background: PERSON_COLORS[k % PERSON_COLORS.length], width: 9, height: 9 }} />
              {people[k].label} {minutesLabel(m.worst)}{over[k] > 0 && Number.isFinite(over[k]) ? ` (+${Math.round(over[k])})` : ""}
            </span>
          ))}
        </div>
        {(hl.good.length > 0 || hl.bad.length > 0) && (
          <div className="rg-hl">
            {hl.good.map((k) => <span key={k} className="is-good">✓ {factorLabel(k)}</span>)}
            {hl.bad.map((k) => <span key={k} className="is-bad">✗ {factorLabel(k)}</span>)}
          </div>
        )}
        {hl.missesMust.length > 0 && <p className="rg-must">Doesn't meet your must-have: {hl.missesMust.map(factorLabel).join(", ")}</p>}
      </button>
      {active && (
        <>
          <AreaFacts area={area} bhk={bhk} labelOf={labelOf} onArea={onArea} />
          <div className="rg-gmaps">
            {people.map((p, k) => p.office && (
              <a key={k} href={googleMapsLink({ lat: area.lat, lng: area.lng }, p.office, p.mode)} target="_blank" rel="noreferrer">
                Check {people.length > 1 ? `${p.label}'s ` : ""}route on Google Maps ↗
              </a>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function StretchCard({ s, bhk, onApply, onFocus }) {
  const parts = [s.extraMin ? `${s.extraMin} more minutes` : "", s.extraRent ? `${inr(s.extraRent)} more a month` : ""].filter(Boolean).join(" and ");
  return (
    <div className="rg-stretch">
      <button type="button" className="rg-stretch-main" onClick={onFocus}>
        <b>{s.area.label}</b>
        <span>{s.why.length ? `Better for ${s.why.join(" and ")}` : "A better fit for what matters to you"} — if you allow {parts}.</span>
        {s.area.rent && <small>{rentLine(s.area.rent, bhk)}</small>}
      </button>
      <button type="button" className="rg-btn" onClick={onApply}>Allow {s.extraMin ? `+${s.extraMin} min` : ""}{s.extraMin && s.extraRent ? " & " : ""}{s.extraRent ? `+${inrShort(s.extraRent)}` : ""}</button>
    </div>
  );
}

/**
 * Phone: the best areas as cards along the bottom of the map — swipe and the
 * map flies to each; tap one for its full picture (the sheet opens on it).
 */
export function AreaSwipe({ ranked, people, bhk, focusKey, onFocus, onOpen }) {
  const ref = useRef(null);
  const top = (ranked || []).slice(0, 5);
  const last = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    let t = null;
    const onScroll = () => {
      clearTimeout(t);
      t = setTimeout(() => {
        const w = el.firstElementChild?.getBoundingClientRect().width || 1;
        const i = Math.max(0, Math.min(top.length - 1, Math.round(el.scrollLeft / (w + 10))));
        if (top[i] && last.current !== top[i].key) { last.current = top[i].key; onFocus(top[i]); }
      }, 140);
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => { el.removeEventListener("scroll", onScroll); clearTimeout(t); };
  }, [top, onFocus]);
  if (!top.length) return null;
  return (
    <div className="rg-swipe" ref={ref} aria-label="Your best areas">
      {top.map((a, i) => (
        <button type="button" key={a.key} className={`rg-swipe-c${focusKey === a.key ? " is-on" : ""}`} onClick={() => onOpen(a)}>
          <span className="rg-area-top">
            <span className="rg-rank">{i + 1}</span>
            <span className="rg-area-name">{a.label}</span>
            <span className="rg-match">{a.match.score}%</span>
          </span>
          {a.rent && <span className="rg-rentline">{rentLine(a.rent, bhk)}</span>}
          <span className="rg-swipe-mins">
            {(a.mins || []).map((m, k) => (
              <span key={k}><i className="rg-dot" style={{ background: PERSON_COLORS[k % PERSON_COLORS.length], width: 8, height: 8 }} />{people[k]?.label} {minutesLabel(m.worst)}</span>
            ))}
          </span>
        </button>
      ))}
    </div>
  );
}

/**
 * The finder's steps. part "start": the current question (steps 1–4, above
 * the map on a phone); part "rest": the results (step 5, below the map).
 */
export default function GuidePlanner({
  part = "all", step, group, people, offices, levels, weights, preset, learnedMoves, bhk, budget, picks = [], mode = "picks",
  ranked, stretch, split, busy, loading, error, focusKey, labelOf, picking, sent, sending,
  onPick, onAdvanced, onUsePicks, onWeights, onStep, onGroup, onPeople, onPickOnMap, onBhk, onBudget, onShow, onFocus, onArea, onStretch,
  onShare, sharing, onSend,
}) {
  const [chosen, setChosen] = useState([]);
  const top = (ranked || []).slice(0, 5);
  const topKey = top.map((a) => a.key).join(",");
  useEffect(() => { setChosen(top.slice(0, 3).map((a) => a.label)); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [topKey]);

  const update = (i, p) => onPeople(people.map((x, k) => (k === i ? p : x)));
  const remove = (i) => onPeople(people.filter((_, k) => k !== i));
  const allReady = people.length > 0 && people.every(ready);
  const hasSchool = people.some((p) => p.school);

  const question = (() => {
    if (step === 1) {
      return <TopPicks picks={picks} mode={mode} levels={levels} onPick={onPick} onAdvanced={onAdvanced} onUsePicks={onUsePicks} onNext={() => onStep(2)} />;
    }
    if (step === 2) {
      return (
        <div className="rg-card">
          <p className="rg-step">Step 2</p>
          <h2 className="rg-q">Who's moving?</h2>
          <div className="rg-groups" role="radiogroup" aria-label="Who's moving">
            {GROUPS.map((g) => {
              const Icon = GROUP_ICONS[g.id];
              return (
                <button type="button" key={g.id} role="radio" aria-checked={group === g.id} className={`rg-group${group === g.id ? " is-on" : ""}`} onClick={() => onGroup(g.id)}>
                  <Icon size={22} /> {g.label}
                </button>
              );
            })}
          </div>
        </div>
      );
    }
    if (step === 3) {
      return (
        <div className="rg-card">
          <p className="rg-step">Step 3</p>
          <h2 className="rg-q">{people.length > 1 ? "Where do you each work?" : "Where do you work?"}</h2>
          <p className="rg-hint">Office hours and how you travel change everything in Bangalore — the map works it out for a normal weekday.</p>
          <div style={{ display: "grid", gap: 12 }}>
            {people.map((p, i) => (
              <PersonCard key={p.id} person={p} index={i} offices={offices}
                canRemove={(group === "flatmates" && people.length > 2 && !p.school) || p.school}
                onChange={(np) => update(i, np)} onRemove={() => remove(i)}
                onPickOnMap={() => onPickOnMap(p.id)} picking={picking === p.id} />
            ))}
            {group === "flatmates" && people.length < MAX_FLATMATES && (
              <button type="button" className="rg-add" onClick={() => onPeople([...people, newPerson(`Flatmate ${people.length + 1}`)])}><Plus size={16} /> Add a flatmate</button>
            )}
            {group === "family" && !hasSchool && (
              <button type="button" className="rg-add" onClick={() => onPeople([...people, schoolTrip()])}><Plus size={16} /> Add kid's school</button>
            )}
            <button type="button" className="rg-go" disabled={!allReady} onClick={() => onStep(4)}>Next: your flat and budget <ArrowRight size={18} /></button>
            {!allReady && <p className="rg-note">Pick {people.length > 1 ? "everyone's" : "your"} office to go on.</p>}
          </div>
        </div>
      );
    }
    if (step === 4) {
      return (
        <div className="rg-card">
          <p className="rg-step">Step 4</p>
          <h2 className="rg-q">Your flat and budget</h2>
          <p className="rg-hint">We show each area's typical rent for this flat type — in a gated society when that matters to you.</p>
          <p className="rg-label">Flat type</p>
          <div className="rg-chips" style={{ marginBottom: 12 }}>
            {BHKS.map(([b]) => <button type="button" key={b} className={`rg-chip${bhk === b ? " is-on" : ""}`} aria-pressed={bhk === b} onClick={() => onBhk(b)}>{b}</button>)}
          </div>
          <p className="rg-label">Most rent you'd pay a month</p>
          <input className="rg-input" style={{ paddingLeft: 12, marginBottom: 12 }} inputMode="numeric" placeholder="₹50,000" value={budget ? inr(budget) : ""}
            onChange={(e) => onBudget(Number(e.target.value.replace(/[^\d]/g, "").slice(0, 7)) || 0)} aria-label="Most rent a month" />
          {error && <p className="rg-err">{error}</p>}
          <button type="button" className="rg-go" disabled={busy || loading} onClick={onShow}>
            {busy || loading
              ? <><Loader2 size={18} className="rg-spin" /> {busy ? "Working out your best areas…" : "Getting the map ready…"}</>
              : <><Briefcase size={18} /> Show my best areas</>}
          </button>
        </div>
      );
    }
    return null;
  })();

  if (part === "start") return question;
  if (step !== 5 || !ranked) return part === "all" ? question : null;

  return (
    <>
      <div className="rg-card">
        <p className="rg-step">Step 5</p>
        <h2 className="rg-q">{people.length > 1 ? "Your best areas, together" : "Your best areas"}</h2>
        <p className="rg-hint">Ranked by what matters to you — commute at office hours, {budget ? "rent for your budget, " : ""}and everything you weighed. Tap an area for its full picture.</p>
        <WeightsRow weights={weights} preset={preset} learnedMoves={learnedMoves} onWeights={onWeights} />
        <div className="rg-results">
          {top.length === 0 && <p className="rg-err">We couldn't find areas for this. Try another way of travelling or a longer ride.</p>}
          {top.map((a, i) => (
            <AreaCard key={a.key} area={a} rank={i + 1} people={people} bhk={bhk} weights={weights} levels={levels} labelOf={labelOf}
              active={focusKey === a.key} onFocus={() => onFocus(a)} onArea={onArea} />
          ))}
          {stretch?.length > 0 && (
            <div className="rg-stretches">
              <p className="rg-label">Worth a stretch</p>
              {stretch.map((s) => <StretchCard key={s.area.key} s={s} bhk={bhk} onApply={() => onStretch(s)} onFocus={() => onFocus(s.area)} />)}
            </div>
          )}
          {split && (
            <div className="rg-split">
              <b>Or take two flats.</b>{" "}
              {split.groups.map((g) => `${g.people.map((k) => people[k].label).join(" + ")} in ${g.area.label}`).join(", and ")}
              {split.strain <= 1 ? " — everyone within their limit." : " — far closer for everyone."}
            </div>
          )}
          {people.some((p) => p.mode === "metro") && top.some((a) => (a.mins || []).some((m) => !Number.isFinite(m.worst))) && (
            <p className="rg-note">No sensible metro route yet for some areas — try the "Mid 2027" or "2028" metro above the map.</p>
          )}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="button" className="rg-btn rg-btn--wa" onClick={onShare} disabled={sharing}><Share2 size={16} /> {sharing ? "Making your map…" : "Share my map"}</button>
            <button type="button" className="rg-btn" onClick={() => onStep(1)}>Change top 3</button>
            <button type="button" className="rg-btn" onClick={() => onStep(3)}>Change offices</button>
          </div>
        </div>
      </div>

      {top.length > 0 && (
        <div className="rg-card">
          <p className="rg-step">Want flats?</p>
          <h2 className="rg-q">Send me flats in these areas</h2>
          {sent ? (
            <div className="rg-done"><Check size={20} /> <span>Done — our team will reach out with flats in {chosen.join(", ")}.</span></div>
          ) : (
            <div style={{ display: "grid", gap: 12 }}>
              <div className="rg-chips">
                {top.map((a) => {
                  const on = chosen.includes(a.label);
                  return (
                    <button type="button" key={a.key} className={`rg-chip${on ? " is-on" : ""}`} aria-pressed={on}
                      onClick={() => setChosen((c) => (on ? c.filter((x) => x !== a.label) : [...c, a.label]))}>{a.label}</button>
                  );
                })}
              </div>
              <p className="rg-note">{bhk}{budget ? ` · up to ${inr(budget)} a month` : ""} — change them in step 4.</p>
              <button type="button" className="rg-go rg-go--mint" disabled={!chosen.length || sending} onClick={() => onSend({ areas: chosen, bhk, budget: Number(budget) || 0 })}>
                <Send size={18} /> {sending ? "Sending…" : "Send me flats here"}
              </button>
            </div>
          )}
        </div>
      )}
    </>
  );
}
