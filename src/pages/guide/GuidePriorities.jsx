/**
 * What matters to you — kept to one screen.
 *
 *   TopPicks       step 1: pick your top 3 tiles, in order (the 1st counts most).
 *   AdvancedPopup  "Mark everything": every factor with Don't care · Nice ·
 *                  Important · Must. Saved, it replaces the top 3.
 *   WeightsRow     after the results: "Weighed by: … · Adjust" — the % weightage,
 *                  folded; opened, every % is editable (the rest move in
 *                  proportion) and the areas re-rank live.
 *
 * The weights are the person's preset; their likes and dislikes keep tuning it
 * (lib/guide/factors.js).
 */
import { useEffect, useState } from "react";
import {
  ArrowRight, Building2, Car, ChevronDown, ChevronUp, Clock, Coffee, Footprints, IndianRupee, Maximize2, RotateCcw, ShieldCheck, SlidersHorizontal,
  Sofa, Sparkles, Sun, TrainFront, X, Zap,
} from "lucide-react";
import { FACTORS, LEVELS, MUST, PICK_COUNT, PICK_KEYS, PICK_LABELS, factorLabel, rebalance } from "../../lib/guide/factors";

const ICONS = {
  commute: Clock, budget: IndianRupee, society: Building2, safety: ShieldCheck, cafes: Coffee, walk: Footprints, traffic: Car, metro: TrainFront,
  space: Maximize2, light: Sun, looks: Sofa, utilities: Zap,
};
/** The short name where there is one (tiles, the weighed-by line). */
export const shortLabel = (k) => PICK_LABELS[k] || factorLabel(k);
const ORDINAL = ["1st", "2nd", "3rd"];

/** Step 1: one screen of tiles, three taps. */
export function TopPicks({ picks, mode, levels, onPick, onAdvanced, onUsePicks, onNext }) {
  const [hint, setHint] = useState(false);
  useEffect(() => { if (picks.length < PICK_COUNT) setHint(false); }, [picks.length]);
  const custom = mode === "advanced";
  const musts = FACTORS.filter((f) => levels[f.key] === MUST).map((f) => shortLabel(f.key));
  const important = FACTORS.filter((f) => levels[f.key] === 2).map((f) => shortLabel(f.key));
  const tap = (k) => {
    if (!picks.includes(k) && picks.length >= PICK_COUNT) { setHint(true); return; }
    onPick(k);
  };
  const done = custom || picks.length === PICK_COUNT;
  return (
    <div className="rg-card">
      <p className="rg-step">Step 1</p>
      <h2 className="rg-q">{custom ? "What matters to you" : "What matters most? Pick 3"}</h2>
      {custom ? (
        <div className="rg-custom">
          <p><b>Your own weightage</b>{musts.length ? ` · ${musts.length} must-have${musts.length === 1 ? "" : "s"}` : ""}</p>
          {musts.length > 0 && <p className="rg-custom-l">Must: {musts.join(", ")}</p>}
          {important.length > 0 && <p className="rg-custom-l">Important: {important.join(", ")}</p>}
          <div className="rg-custom-acts">
            <button type="button" className="rg-btn" onClick={onAdvanced}><SlidersHorizontal size={15} /> Edit</button>
            <button type="button" className="rg-link" onClick={onUsePicks}>Pick a top 3 instead</button>
          </div>
        </div>
      ) : (
        <>
          <p className="rg-hint">Tap in order — your 1st counts most. <b className="rg-count">{picks.length} of {PICK_COUNT}</b></p>
          <div className="rg-tiles" role="group" aria-label="Pick your top 3">
            {PICK_KEYS.map((k) => {
              const Icon = ICONS[k];
              const i = picks.indexOf(k);
              const full = i < 0 && picks.length >= PICK_COUNT;
              return (
                <button type="button" key={k} className={`rg-tile${i >= 0 ? " is-on" : ""}${full ? " is-full" : ""}`} aria-pressed={i >= 0}
                  aria-label={`${PICK_LABELS[k]}${i >= 0 ? ` — your ${ORDINAL[i]} pick` : ""}`} onClick={() => tap(k)}>
                  {i >= 0 && <span className="rg-tile-n">{i + 1}</span>}
                  <Icon size={20} aria-hidden="true" />
                  <span>{PICK_LABELS[k]}</span>
                </button>
              );
            })}
          </div>
          {hint && <p className="rg-note rg-note--warn" role="status">That's 3 — tap one of your picks to swap it out.</p>}
          <button type="button" className="rg-link rg-adv" onClick={onAdvanced}><SlidersHorizontal size={13} /> Advanced: mark everything (must-haves too)</button>
        </>
      )}
      <button type="button" className="rg-go" onClick={onNext} disabled={!done} style={{ marginTop: 12 }}>
        Next: who's moving <ArrowRight size={18} />
      </button>
    </div>
  );
}

function LevelRow({ f, level, onLevel }) {
  return (
    <div className="rg-prio">
      <span className="rg-prio-l">{f.label}</span>
      <div className="rg-seg" role="radiogroup" aria-label={f.label}>
        {LEVELS.map((l) => (
          <button type="button" key={l.id} role="radio" aria-checked={level === l.id}
            className={`rg-seg-b is-l${l.id}${level === l.id ? " is-on" : ""}`} onClick={() => onLevel(f.key, l.id)} title={l.label}>
            {l.short}
          </button>
        ))}
      </div>
    </div>
  );
}

/** "Mark everything": every factor, four levels, saved as one go. */
export function AdvancedPopup({ open, startLevels, onSave, onClose }) {
  const [draft, setDraft] = useState(startLevels);
  useEffect(() => { if (open) setDraft(startLevels); }, [open, startLevels]);
  useEffect(() => {
    if (!open) return undefined;
    const esc = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", esc);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", esc); document.body.style.overflow = prev; };
  }, [open, onClose]);
  if (!open) return null;
  const set = (k, v) => setDraft((d) => ({ ...d, [k]: v }));
  const area = FACTORS.filter((f) => f.kind === "area");
  const flat = FACTORS.filter((f) => f.kind === "flat");
  return (
    <div className="rg-modal" role="dialog" aria-modal="true" aria-labelledby="rg-adv-h" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="rg-modal-box">
        <div className="rg-modal-head">
          <h2 id="rg-adv-h">Mark everything</h2>
          <button type="button" className="rg-x" onClick={onClose} aria-label="Close"><X size={16} /></button>
        </div>
        <p className="rg-hint" style={{ margin: "0 0 10px" }}>One tap each. <b>Must</b> weighs heavily, and we warn you when an area misses it.</p>
        <div className="rg-modal-body">
          <p className="rg-label">About the area</p>
          <div className="rg-prios">{area.map((f) => <LevelRow key={f.key} f={f} level={draft[f.key] ?? 0} onLevel={set} />)}</div>
          <p className="rg-label" style={{ marginTop: 14 }}>About the flat</p>
          <div className="rg-prios">{flat.map((f) => <LevelRow key={f.key} f={f} level={draft[f.key] ?? 0} onLevel={set} />)}</div>
        </div>
        <div className="rg-modal-foot">
          <button type="button" className="rg-btn" onClick={onClose}>Cancel</button>
          <button type="button" className="rg-go" style={{ width: "auto", flex: 1 }} onClick={() => onSave(draft)}>Save</button>
        </div>
      </div>
    </div>
  );
}

function WeightRow({ k, value, onChange }) {
  const [draft, setDraft] = useState(null);
  const commit = () => { if (draft !== null) { onChange(k, Number(draft) || 0); setDraft(null); } };
  return (
    <div className="rg-wt">
      <span className="rg-wt-l">{shortLabel(k)}</span>
      <span className="rg-wt-bar"><i style={{ width: `${value}%` }} /></span>
      <span className="rg-wt-n">
        <button type="button" aria-label={`Less ${shortLabel(k)}`} onClick={() => onChange(k, value - 1)} disabled={value <= 0}>−</button>
        <input inputMode="numeric" value={draft ?? value} aria-label={`${shortLabel(k)} weight`}
          onChange={(e) => setDraft(e.target.value.replace(/[^\d]/g, "").slice(0, 3))} onBlur={commit} onKeyDown={(e) => { if (e.key === "Enter") commit(); }} />
        <b>%</b>
        <button type="button" aria-label={`More ${shortLabel(k)}`} onClick={() => onChange(k, value + 1)} disabled={value >= 100}>+</button>
      </span>
    </div>
  );
}

/** After the results: what the ranking weighed, folded to one line; open to adjust (re-ranks live). */
export function WeightsRow({ weights, preset, learnedMoves, onWeights }) {
  const [open, setOpen] = useState(false);
  const [all, setAll] = useState(false);
  const sorted = FACTORS.map((f) => f.key).filter((k) => (weights[k] || 0) > 0).sort((a, b) => weights[b] - weights[a]);
  const shown = all ? sorted : sorted.slice(0, 6);
  const edited = JSON.stringify(weights) !== JSON.stringify(preset);
  const setOne = (k, v) => onWeights(rebalance(weights, k, v));
  return (
    <div className={`rg-wrow${open ? " is-open" : ""}`}>
      <button type="button" className="rg-wrow-btn" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <span><b>Weighed by:</b> {sorted.slice(0, 3).map((k) => `${shortLabel(k)} ${weights[k]}%`).join(" · ")}{sorted.length > 3 ? " …" : ""}</span>
        <em>{open ? "Done" : "Adjust"} {open ? <ChevronUp size={14} /> : <ChevronDown size={14} />}</em>
      </button>
      {open && (
        <div className="rg-wts">
          {learnedMoves?.length > 0 && (
            <p className="rg-learnt"><Sparkles size={14} /> From the flats you've liked and disliked: {learnedMoves.map((m) => `${shortLabel(m.key)} ${m.from}% → ${m.to}%`).join(", ")}.</p>
          )}
          {shown.map((k) => <WeightRow key={k} k={k} value={weights[k] || 0} onChange={setOne} />)}
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            {!all && sorted.length > 6 && <button type="button" className="rg-link" onClick={() => setAll(true)}>Show all {sorted.length}</button>}
            {edited && <button type="button" className="rg-link" onClick={() => onWeights(preset)}><RotateCcw size={12} /> Back to my answers</button>}
          </div>
          <p className="rg-note">Raise one and the others come down so it stays 100%. The areas re-rank as you go — and we use the same weightage when we pick flats for you.</p>
        </div>
      )}
    </div>
  );
}
