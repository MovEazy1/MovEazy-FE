/**
 * What's on the map, kept simple: one row of chips for what the visitor wants
 * to check (their fit, gated societies, walkability, cafes, local traffic,
 * rent) with what the colours mean written in words under it, and one
 * "Layers" button for the rest (the office-hour jam timer, the metro year,
 * which pins show). The Traffic chip brings the jam timer out by itself.
 */
import { useEffect, useRef } from "react";
import { Building2, Car, Coffee, Footprints, IndianRupee, Layers, Pause, Play, Star, X } from "lucide-react";
import { timeLabel } from "../../lib/guide/plan";

export const LENS_CHIPS = [
  ["match", "For you", Star], ["society", "Societies", Building2], ["walk", "Walkable", Footprints],
  ["cafes", "Cafes", Coffee], ["traffic", "Traffic", Car], ["rent", "Rent", IndianRupee],
];
const METRO_DATES = [["", "Today"], ["2027-06", "Mid 2027"], ["2028-03", "2028"]];
const LAYERS = [["jams", "Highway jams"], ["metro", "Metro"], ["societies", "Society pins"], ["rents", "Rent labels"]];
const JAM_LEGEND = [["#16A34A", "Moving"], ["#EAB308", "Slow"], ["#F97316", "Crawling"], ["#DC2626", "Jammed"]];
const HEAT_LEGEND = [["#10B981", "Easy"], ["#84CC16", "Within limit"], ["#F59E0B", "A bit over"], ["#EF4444", "Far over"]];

function JamClock({ hour, playing, onPlay, onHour }) {
  return (
    <div className="rg-clock">
      <button type="button" className="rg-play" onClick={onPlay} aria-label={playing ? "Pause the jam timer" : "Play the jam timer"}>
        {playing ? <Pause size={16} /> : <Play size={16} />}
      </button>
      <b>Weekday {timeLabel(hour)}</b>
      <input type="range" min={7} max={23} step={0.5} value={hour} onChange={(e) => onHour(Number(e.target.value))} aria-label="Time of day for the jams" />
    </div>
  );
}

export default function MapControls({
  lens, onLens, hasFit, words, heat, hour, playing, onPlay, onHour, when, onWhen, layers, onLayer, layersOpen, onLayersOpen,
}) {
  const popRef = useRef(null);
  useEffect(() => {
    if (!layersOpen) return undefined;
    const away = (e) => { if (popRef.current && !popRef.current.contains(e.target)) onLayersOpen(false); };
    const esc = (e) => { if (e.key === "Escape") onLayersOpen(false); };
    document.addEventListener("pointerdown", away);
    window.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", away); window.removeEventListener("keydown", esc); };
  }, [layersOpen, onLayersOpen]);
  const chips = LENS_CHIPS.filter(([v]) => v !== "match" || hasFit);
  return (
    <div className="rg-mc">
      <div className="rg-mc-top">
        <div className="rg-lenses" role="radiogroup" aria-label="What do you want to see on the map?">
          {chips.map(([v, label, Icon]) => (
            <button type="button" key={v} role="radio" aria-checked={lens === v} className={`rg-lensb${lens === v ? " is-on" : ""}`}
              onClick={() => onLens(lens === v ? "" : v)}>
              <Icon size={14} aria-hidden="true" /> {label}
            </button>
          ))}
        </div>
        <div className="rg-layers" ref={popRef}>
          <button type="button" className={`rg-layers-btn${layersOpen ? " is-on" : ""}`} aria-label="Layers" aria-expanded={layersOpen} onClick={() => onLayersOpen(!layersOpen)}>
            <Layers size={15} aria-hidden="true" /> <span>Layers</span>
          </button>
          {layersOpen && (
            <div className="rg-layers-pop" role="dialog" aria-label="Map layers">
              <div className="rg-layers-head"><b>Layers</b><button type="button" className="rg-x" onClick={() => onLayersOpen(false)} aria-label="Close"><X size={14} /></button></div>
              <p className="rg-label">Office-hour jams</p>
              <JamClock hour={hour} playing={playing} onPlay={onPlay} onHour={onHour} />
              <p className="rg-label">Metro as of</p>
              <div className="rg-chips">
                {METRO_DATES.map(([v, l]) => <button type="button" key={l} className={`rg-chip${when === v ? " is-on" : ""}`} aria-pressed={when === v} onClick={() => onWhen(v)}>{l}</button>)}
              </div>
              <p className="rg-label">Show on the map</p>
              <div className="rg-chips">
                {LAYERS.map(([k, l]) => <button type="button" key={k} className={`rg-chip${layers[k] ? " is-on" : ""}`} aria-pressed={layers[k]} onClick={() => onLayer(k)}>{l}</button>)}
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="rg-mc-under">
        {lens === "traffic" && <JamClock hour={hour} playing={playing} onPlay={onPlay} onHour={onHour} />}
        <div className="rg-legend" aria-live="polite">
          {lens && words ? (
            <>
              <span className="rg-legend-key"><i className="sq" style={{ background: "#16A34A" }} /><i className="sq" style={{ background: "#EAB308" }} /><i className="sq" style={{ background: "#DC2626" }} />{words.key}</span>
              {(words.best || words.worst) && <span className="rg-legend-names">{[words.best, words.worst].filter(Boolean).join(" · ")}</span>}
              {lens === "traffic" && <span className="rg-legend-names">Lines: highway jams at {timeLabel(hour)} — press play to watch the day.</span>}
            </>
          ) : (
            <span className="rg-legend-key">
              {(heat ? HEAT_LEGEND : JAM_LEGEND).map(([c, l]) => <span key={l} className="rg-legend-i"><i className={heat ? "sq" : ""} style={{ background: c }} />{l}</span>)}
              <span className="rg-legend-i"><i className="sq" style={{ background: "#DC2626", borderRadius: 99 }} />Choke point</span>
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
