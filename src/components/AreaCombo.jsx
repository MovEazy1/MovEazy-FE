import { useId, useMemo, useRef, useState } from "react";
import { matchParts, noAreaMatch, searchAreas } from "../lib/areaSearch";

/**
 * Pick one area by typing, Google-style (lib/areaSearch.js): the list updates
 * with every key, best match first; ↑/↓ and Enter, or tap. Only areas on
 * `names` can be picked (no free text) — one city's list, from useAreas(city).
 * A saved area that's no longer on the list still shows as the value.
 *
 * Styled by the form it sits in: `className` / `style` go on the input.
 */
export default function AreaCombo({ value = "", onChange, names = [], cityName = "", placeholder = "Type an area…", className = "", style, disabled = false, id, ariaLabel = "Locality", limit = 8 }) {
  const [q, setQ] = useState(null); // null: not typing — the box shows the value
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const listId = useId();
  const inputRef = useRef(null);
  const typed = q ?? "";
  // Nothing typed yet: the whole list, A–Z, so it still works like a dropdown.
  const hits = useMemo(() => (typed.trim() ? searchAreas(typed, names, { limit }) : names), [typed, names, limit]);

  const pick = (name) => {
    onChange?.(name);
    setQ(null);
    setOpen(false);
    inputRef.current?.blur();
  };
  const onKeyDown = (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setActive((i) => Math.min(i + 1, hits.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => Math.max(i - 1, 0)); }
    else if (e.key === "Enter") { if (open && hits[active]) { e.preventDefault(); pick(hits[active]); } }
    else if (e.key === "Escape") { setQ(null); setOpen(false); }
  };

  return (
    <div style={{ position: "relative" }}>
      <input
        ref={inputRef}
        id={id}
        type="text"
        role="combobox"
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && hits[active] ? `${listId}-${active}` : undefined}
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="done"
        className={className}
        style={style}
        disabled={disabled}
        placeholder={value || placeholder}
        value={q ?? value}
        onFocus={(e) => { setQ(""); setActive(0); setOpen(true); e.target.select?.(); }}
        onChange={(e) => { setQ(e.target.value); setActive(0); setOpen(true); }}
        onBlur={() => setTimeout(() => { setQ(null); setOpen(false); }, 150)}
        onKeyDown={onKeyDown}
      />
      {open && (
        <ul id={listId} role="listbox" className="area-combo-list"
          style={{ position: "absolute", top: "calc(100% + 4px)", left: 0, right: 0, zIndex: 1000, margin: 0, padding: 4, listStyle: "none",
            background: "#fff", color: "#10221E", border: "1px solid #DFE5E3", borderRadius: 8, boxShadow: "0 12px 30px rgba(15,23,42,.16)",
            maxHeight: 264, overflowY: "auto", fontSize: 14 }}>
          {hits.map((n, i) => {
            const [pre, hit, post] = matchParts(n, typed);
            return (
              <li key={n} id={`${listId}-${i}`} role="option" aria-selected={i === active}
                onMouseDown={(e) => { e.preventDefault(); pick(n); }}
                onMouseEnter={() => setActive(i)}
                style={{ padding: "9px 10px", borderRadius: 6, cursor: "pointer", background: i === active ? "#E6F2EF" : "transparent", fontWeight: n === value ? 700 : 400 }}>
                {pre}<b>{hit}</b>{post}
              </li>
            );
          })}
          {hits.length === 0 && (
            <li style={{ padding: "9px 10px", color: "#7B918C", fontSize: 13 }}>{noAreaMatch(typed, cityName)}</li>
          )}
        </ul>
      )}
    </div>
  );
}
