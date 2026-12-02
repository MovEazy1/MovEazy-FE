/**
 * Step 1 of the finder: what matters to you. One tap per factor (Don't care
 * · Nice · Important · Must), then the weightage it adds up to — every %
 * editable, the rest moving in proportion so the total stays 100. These are
 * the person's preset; their likes and dislikes keep tuning it
 * (lib/guide/factors.js).
 */
import { useState } from "react";
import { ArrowRight, Info, RotateCcw, Sparkles } from "lucide-react";
import { FACTORS, LEVELS, factorLabel, rebalance } from "../../lib/guide/factors";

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

function WeightRow({ k, value, onChange }) {
  const [draft, setDraft] = useState(null);
  const commit = () => { if (draft !== null) { onChange(k, Number(draft) || 0); setDraft(null); } };
  return (
    <div className="rg-wt">
      <span className="rg-wt-l">{factorLabel(k)}</span>
      <span className="rg-wt-bar"><i style={{ width: `${value}%` }} /></span>
      <span className="rg-wt-n">
        <button type="button" aria-label={`Less ${factorLabel(k)}`} onClick={() => onChange(k, value - 1)} disabled={value <= 0}>−</button>
        <input inputMode="numeric" value={draft ?? value} aria-label={`${factorLabel(k)} weight`}
          onChange={(e) => setDraft(e.target.value.replace(/[^\d]/g, "").slice(0, 3))} onBlur={commit} onKeyDown={(e) => { if (e.key === "Enter") commit(); }} />
        <b>%</b>
        <button type="button" aria-label={`More ${factorLabel(k)}`} onClick={() => onChange(k, value + 1)} disabled={value >= 100}>+</button>
      </span>
    </div>
  );
}

export default function GuidePriorities({ levels, weights, preset, learnedMoves, onLevel, onWeights, onNext }) {
  const [all, setAll] = useState(false);
  const area = FACTORS.filter((f) => f.kind === "area");
  const flat = FACTORS.filter((f) => f.kind === "flat");
  const sorted = FACTORS.map((f) => f.key).sort((a, b) => (weights[b] || 0) - (weights[a] || 0));
  const shown = all ? sorted : sorted.filter((k) => (weights[k] || 0) > 0);
  const edited = JSON.stringify(weights) !== JSON.stringify(preset);
  const setOne = (k, v) => onWeights(rebalance(weights, k, v));
  return (
    <div className="rg-card">
      <p className="rg-step">Step 1</p>
      <h2 className="rg-q">What matters to you?</h2>
      <p className="rg-hint">One tap each. A flat is a very personal choice — we turn your answers into a weightage, suggest areas by it, and keep learning from the flats you like.</p>
      <p className="rg-label">About the area</p>
      <div className="rg-prios">{area.map((f) => <LevelRow key={f.key} f={f} level={levels[f.key] ?? 0} onLevel={onLevel} />)}</div>
      <p className="rg-label" style={{ marginTop: 14 }}>About the flat</p>
      <div className="rg-prios">{flat.map((f) => <LevelRow key={f.key} f={f} level={levels[f.key] ?? 0} onLevel={onLevel} />)}</div>

      <div className="rg-wts">
        <div className="rg-wts-head">
          <b>Your weightage</b>
          <span>adds up to 100%</span>
          {edited && <button type="button" className="rg-link" onClick={() => onWeights(preset)}><RotateCcw size={13} /> Back to my answers</button>}
        </div>
        {learnedMoves?.length > 0 && (
          <p className="rg-learnt"><Sparkles size={14} /> From the flats you've liked and disliked: {learnedMoves.map((m) => `${factorLabel(m.key)} ${m.from}% → ${m.to}%`).join(", ")}.</p>
        )}
        {shown.map((k) => <WeightRow key={k} k={k} value={weights[k] || 0} onChange={setOne} />)}
        {!all && sorted.some((k) => !(weights[k] > 0)) && (
          <button type="button" className="rg-link" onClick={() => setAll(true)}>+ Show the factors at 0%</button>
        )}
        <p className="rg-note"><Info size={12} style={{ verticalAlign: "-2px" }} /> Raise one and the others come down in proportion. We use the same weightage when we pick flats for you.</p>
      </div>
      <button type="button" className="rg-go" onClick={onNext} style={{ marginTop: 14 }}>Next: who's moving <ArrowRight size={18} /></button>
    </div>
  );
}
