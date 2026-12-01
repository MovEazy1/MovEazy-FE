/**
 * "On this page" for the rental guide, so nobody thinks it's only a map: a
 * sticky list on the left on a laptop, a swipeable bar of chips under the
 * header on a phone. The section on screen is highlighted; tapping one
 * scrolls to it.
 */
import { useEffect, useRef, useState } from "react";

export default function GuideContents({ items, variant = "rail" }) {
  const [active, setActive] = useState(items[0]?.id);
  const barRef = useRef(null);
  const key = items.map((i) => i.id).join("|");

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return undefined;
    const seen = new Map();
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) seen.set(e.target.id, e.isIntersecting ? e.boundingClientRect.top : null);
      // The topmost section in the reading band wins.
      const on = [...seen.entries()].filter(([, top]) => top !== null).sort((a, b) => a[1] - b[1])[0];
      if (on) setActive(on[0]);
    }, { rootMargin: "-25% 0px -60% 0px" });
    for (const { id } of items) { const el = document.getElementById(id); if (el) io.observe(el); }
    return () => io.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  // The bar keeps the active chip in view — sideways only, never moving the page.
  useEffect(() => {
    if (variant !== "bar") return;
    const bar = barRef.current;
    const chip = bar?.querySelector(`[data-id="${active}"]`);
    if (!bar || !chip || bar.offsetParent === null) return;
    bar.scrollTo({ left: chip.offsetLeft - (bar.clientWidth - chip.clientWidth) / 2, behavior: "smooth" });
  }, [active, variant]);

  const go = (e, id) => {
    e.preventDefault();
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
    setActive(id);
  };

  if (variant === "bar") {
    return (
      <nav className="rg-bar" aria-label="On this page" ref={barRef}>
        {items.map((it) => (
          <a key={it.id} href={`#${it.id}`} data-id={it.id} className={`rg-bar-chip${active === it.id ? " is-on" : ""}`}
            aria-current={active === it.id ? "true" : undefined} onClick={(e) => go(e, it.id)}>{it.label}</a>
        ))}
      </nav>
    );
  }
  return (
    <nav className="rg-rail" aria-label="On this page">
      <p className="rg-rail-h">On this page</p>
      <ol>
        {items.map((it, i) => (
          <li key={it.id}>
            <a href={`#${it.id}`} className={active === it.id ? "is-on" : ""} aria-current={active === it.id ? "true" : undefined} onClick={(e) => go(e, it.id)}>
              <span>{i === 0 ? "◎" : String(i).padStart(2, "0")}</span>{it.label}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}
