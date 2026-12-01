/**
 * The rental guide's three tiny steps: who's moving → where each of you works
 * (and when, how, how long a ride is OK) → your best areas, with "Send me
 * flats here" (the only step that asks for a phone number).
 */
import { useEffect, useRef, useState } from "react";
import { Bike, Briefcase, Bus, Car, Check, Heart, Loader2, MapPin, Plus, Search, Send, Share2, TrainFront, User, Users, X } from "lucide-react";
import { searchPlaces } from "../../lib/geocode";
import {
  GROUPS, MAX_FLATMATES, MODE_LABELS, PERSON_COLORS, TIMES, googleMapsLink, inr, inrShort, minutesLabel, newPerson, ready, rentFor, schoolTrip,
} from "../../lib/guide/plan";

const GROUP_ICONS = { solo: User, family: Heart, flatmates: Users };
const MODE_ICONS = { car: Car, bike: Bike, metro: TrainFront, shuttle: Bus };
const BHKS = [["1 RK", "r1"], ["1 BHK", "r1"], ["2 BHK", "r2"], ["3 BHK", "r3"]];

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

function AreaCard({ area, rank, people, rents, active, onFocus }) {
  const r = rentFor(rents, area.label);
  const rent = r?.r2 ? `2 BHK ${inrShort(r.r2)}` : r?.r1 ? `1 BHK ${inrShort(r.r1)}` : r?.r3 ? `3 BHK ${inrShort(r.r3)}` : "";
  const over = area.mins.map((m, k) => (Number.isFinite(m.worst) ? m.worst - people[k].limit : Infinity));
  const allOk = over.every((o) => o <= 0);
  return (
    <button type="button" className={`rg-area${active ? " is-on" : ""}`} onClick={onFocus}>
      <div className="rg-area-top">
        <span className="rg-rank">{rank}</span>
        <span className="rg-area-name">{area.label}</span>
        {rent && <span className="rg-rent">{rent}</span>}
      </div>
      <div className="rg-mins">
        {area.mins.map((m, k) => (
          <span key={k} className={`rg-min ${over[k] <= 0 ? "is-ok" : "is-over"}`} title={`Morning ${minutesLabel(m.am)} · Evening ${minutesLabel(m.pm)}`}>
            <span className="rg-dot" style={{ background: PERSON_COLORS[k % PERSON_COLORS.length], width: 9, height: 9 }} />
            {people[k].label} {minutesLabel(m.worst)}
          </span>
        ))}
      </div>
      <p className={`rg-verdict${allOk ? " is-ok" : ""}`}>
        {allOk
          ? (people.length > 1 ? "Within everyone's limit" : "Within your limit")
          : over.map((o, k) => {
            if (o <= 0) return null;
            return Number.isFinite(o) ? `${people[k].label} ${Math.round(o)} min over` : `No sensible ${MODE_LABELS[people[k].mode].toLowerCase()} route for ${people[k].label}`;
          }).filter(Boolean).join(" · ")}
      </p>
      {active && (
        <div className="rg-gmaps">
          {people.map((p, k) => (
            <a key={k} href={googleMapsLink({ lat: area.lat, lng: area.lng }, p.office, p.mode)} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>
              Check {people.length > 1 ? `${p.label}'s ` : ""}route on Google Maps ↗
            </a>
          ))}
        </div>
      )}
    </button>
  );
}

export default function GuidePlanner({
  part = "all", group, people, offices, result, busy, loading, error, focusKey, rents, picking, sent, sending,
  onGroup, onPeople, onPickOnMap, onShow, onEdit, onFocus, onShare, sharing, onSend,
}) {
  const [bhk, setBhk] = useState("2 BHK");
  const [budget, setBudget] = useState("");
  const [chosen, setChosen] = useState([]);
  const top = result?.ranked?.slice(0, 5) || [];
  useEffect(() => { setChosen(top.slice(0, 3).map((a) => a.label)); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result]);

  const update = (i, p) => onPeople(people.map((x, k) => (k === i ? p : x)));
  const remove = (i) => onPeople(people.filter((_, k) => k !== i));
  const allReady = people.length > 0 && people.every(ready);
  const hasSchool = people.some((p) => p.school);

  const start = (
    <div className="rg-card">
        <p className="rg-step">Step 1</p>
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
  if (part === "start") return start;
  return (
    <>
      {part === "all" && start}
      {group && !result && (
        <div className="rg-card">
          <p className="rg-step">Step 2</p>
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
            {error && <p className="rg-err">{error}</p>}
            <button type="button" className="rg-go" disabled={!allReady || busy || loading} onClick={onShow}>
              {busy || (loading && allReady)
                ? <><Loader2 size={18} className="rg-spin" /> {busy ? "Working out the commutes…" : "Getting the map ready…"}</>
                : <><Briefcase size={18} /> Show my best areas</>}
            </button>
            {!allReady && <p className="rg-note">Pick {people.length > 1 ? "everyone's" : "your"} office to see the best areas.</p>}
          </div>
        </div>
      )}

      {result && (
        <div className="rg-card">
          <p className="rg-step">Step 3</p>
          <h2 className="rg-q">{people.length > 1 ? "Your best areas, together" : "Your best areas"}</h2>
          <p className="rg-hint">Weekday office hours, the slower of your morning and evening trips. Green on the map = within {people.length > 1 ? "everyone's" : "your"} limit.</p>
          <div className="rg-results">
            {top.length === 0 && <p className="rg-err">We couldn't find a commute for this. Try another way of travelling or a longer ride.</p>}
            {top.map((a, i) => (
              <AreaCard key={a.key} area={a} rank={i + 1} people={people} rents={rents} active={focusKey === a.key} onFocus={() => onFocus(a)} />
            ))}
            {result.split && (
              <div className="rg-split">
                <b>Or take two flats.</b>{" "}
                {result.split.groups.map((g) => `${g.people.map((k) => people[k].label).join(" + ")} in ${g.area.label}`).join(", and ")}
                {result.split.strain <= 1 ? " — everyone within their limit." : " — far closer for everyone."}
              </div>
            )}
            {people.some((p) => p.mode === "metro") && top.some((a) => a.mins.some((m) => !Number.isFinite(m.worst))) && (
              <p className="rg-note">No sensible metro route yet for some areas — try the "Mid 2027" or "2028" metro above the map.</p>
            )}
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button type="button" className="rg-btn rg-btn--wa" onClick={onShare} disabled={sharing}><Share2 size={16} /> {sharing ? "Making your map…" : "Share my map"}</button>
              <button type="button" className="rg-btn" onClick={onEdit}>Change offices</button>
            </div>
          </div>
        </div>
      )}

      {result && top.length > 0 && (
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
              <div className="rg-chips">
                {BHKS.map(([b]) => <button type="button" key={b} className={`rg-chip${bhk === b ? " is-on" : ""}`} aria-pressed={bhk === b} onClick={() => setBhk(b)}>{b}</button>)}
              </div>
              <input className="rg-input" style={{ paddingLeft: 12 }} inputMode="numeric" placeholder="Max rent a month (₹)" value={budget ? inr(budget) : ""}
                onChange={(e) => setBudget(e.target.value.replace(/[^\d]/g, "").slice(0, 7))} aria-label="Max rent a month" />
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
