/**
 * The Priority closures sheet's pop-ups and side panels (CrmPriorityPage.jsx):
 * the Properties picker, a day's history, the filter menus, Hot picks,
 * Suggested and Today.
 */
import CodeText from "../../components/CodeText";
import { flatCode } from "../../lib/flatCodes";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Flame, Send, X } from "lucide-react";
import { Btn, C, Chip, Empty, inr, relTime, shortDate } from "./crmUi";
import { BrokerTag } from "./BrokerMark";
import { coverPhoto } from "../../lib/listingMedia";
import { flatPool, scorecard, suggestions } from "../../lib/crmPriority";
import { byTeam, flatName, flatsIn, hotFor, poolsOf, searchFlats } from "../../lib/prioritySheet";

/** Beside what opened it, kept on screen; a sheet from the bottom on a phone. */
export function Popover({ rect, width = 320, phone, onClose, children }) {
  const box = useRef(null);
  const [at, setAt] = useState(null);
  useLayoutEffect(() => {
    if (phone || !box.current) return;
    const h = box.current.offsetHeight;
    const below = window.innerHeight - rect.bottom - 12;
    const up = h > below && rect.top > below;
    setAt({
      left: Math.max(8, Math.min(rect.left, window.innerWidth - width - 8)),
      ...(up ? { bottom: window.innerHeight - rect.top + 4, maxHeight: rect.top - 12 } : { top: rect.bottom + 4, maxHeight: below }),
    });
  }, [rect, width, phone]);
  useEffect(() => {
    const esc = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);
  return (
    <>
      <div className="ps-scrim" onClick={onClose} />
      <div ref={box} className="ps-pop" role="dialog" style={{ width, maxHeight: 460, ...(at ?? { left: 0, top: 0, visibility: phone ? undefined : "hidden" }) }}>
        {children}
      </div>
    </>
  );
}

/** "Status ▾": tick any number. options: [[id, label, count]]. */
/** `one`: a single pick at a time, shown on the chip itself. */
export function FilterMenu({ label, options, value, onFlip, onClear, phone, one = false }) {
  const [rect, setRect] = useState(null);
  return (
    <>
      <Chip on={value.length > 0} aria-haspopup="dialog" onClick={(e) => setRect(e.currentTarget.getBoundingClientRect())}>
        {label}{value.length ? ` · ${one ? options.find(([id]) => id === value[0])?.[1] ?? "" : value.length}` : ""} <ChevronDown size={12} />
      </Chip>
      {rect && (
        <Popover rect={rect} width={230} phone={phone} onClose={() => setRect(null)}>
          <div className="ps-pop-body" style={{ padding: "6px 0" }}>
            {options.length === 0 && <Empty pad={14}>Nothing to pick.</Empty>}
            {options.map(([id, l, n]) => (
              <label key={id} className="ps-opt"><input type={one ? "radio" : "checkbox"} name={one ? label : undefined} checked={value.includes(id)} onChange={() => onFlip(id)} /><span>{l}</span><span className="crm-mute crm-num">{n}</span></label>
            ))}
          </div>
          {value.length > 0 && <div style={{ padding: 8, borderTop: `1px solid ${C.line}` }}><Btn sm onClick={() => { onClear(); setRect(null); }}>Clear</Btn></div>}
        </Popover>
      )}
    </>
  );
}

function Flame_({ on, onClick }) {
  return (
    <button type="button" className={on ? "ps-flame ps-flame--on" : "ps-flame"} aria-pressed={on} title={on ? "Hot pick. Tap to unmark" : "Mark as a hot pick"} onClick={onClick}>
      <Flame size={16} />
    </button>
  );
}

function FlatLine({ l, sentAt, score, checked, onCheck, hot, onHot }) {
  const cover = coverPhoto([l.cover_image_url, ...(l.images ?? [])]);
  const body = (
    <>
      {cover ? <img src={cover} alt="" loading="lazy" /> : <span className="ps-noimg" />}
      <span style={{ minWidth: 0, flex: 1 }}>
        <b>{flatName(l)}</b>
        <small className="crm-num">{[inr(l.rent), l.furnishing, score != null && `${score}% fit`, flatCode(l)].filter(Boolean).join(" · ")}</small>
        {sentAt ? <small style={{ color: C.gold }}>Sent {shortDate(sentAt)}</small> : null}
      </span>
    </>
  );
  return (
    <div className="ps-flat">
      {onCheck ? <label><input type="checkbox" checked={checked} onChange={onCheck} />{body}</label> : <label style={{ cursor: "default" }}>{body}</label>}
      <Flame_ on={hot} onClick={onHot} />
    </div>
  );
}

/** Tick flats for one client: the hot picks that fit, or a search over every live flat. */
export function PropertiesPicker({ r, flats, hot, picks, onPick, onHot, onSend, onMarkHot }) {
  const [q, setQ] = useState("");
  const city = r.c.city || "Bengaluru";
  const offered = useMemo(() => hotFor({ flats, hot, city, flatTypes: r.types, req: r.need, sent: r.sent }), [flats, hot, city, r]);
  const found = useMemo(() => searchFlats({ flats, city, query: q }), [flats, city, q]);
  // What was ticked from a search stays in view once the search is cleared.
  const others = useMemo(() => {
    const on = new Set(offered.map((x) => x.l.property_id));
    return picks.filter((id) => !on.has(id)).map((id) => flats.find((l) => l.property_id === id)).filter(Boolean);
  }, [picks, offered, flats]);
  const line = (l, more = {}) => (
    <FlatLine key={l.property_id} l={l} sentAt={r.sent.get(l.property_id)} checked={picks.includes(l.property_id)} onCheck={() => onPick(l.property_id)}
      hot={hot.has(l.property_id)} onHot={() => onHot(l.property_id, !hot.has(l.property_id))} {...more} />
  );
  const want = poolsOf(r.types).map((p) => `${p}${p === "4" ? "+" : ""} BHK`).join(" / ");
  return (
    <>
      <div style={{ padding: 10, borderBottom: `1px solid ${C.line}`, display: "grid", gap: 6 }}>
        <b>{r.c.name || "Client"} <span className="crm-mute" style={{ fontWeight: 400 }}>{[r.types.join(" / "), r.areas.slice(0, 2).join(", "), r.facts.budget.max && `up to ${inr(r.facts.budget.max)}`].filter(Boolean).join(" · ")}</span></b>
        <input className="crm-input" type="search" placeholder="Search all live flats: area, BHK, rent, ID" aria-label="Search all live flats" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="ps-pop-body" style={{ flex: 1 }}>
        {q.trim() ? (
          <>
            <div className="ps-sub">All live flats in {city}</div>
            {found.length ? found.map((l) => line(l)) : <Empty pad={18}>No live flat matches.</Empty>}
          </>
        ) : (
          <>
            {others.length > 0 && <><div className="ps-sub">Selected from search</div>{others.map((l) => line(l))}</>}
            <div className="ps-sub">Hot picks{want ? ` · ${want}` : ""}</div>
            {offered.length ? offered.map((x) => line(x.l, { score: r.areas.length || r.facts.budget.max ? x.score : null })) : (
              <div style={{ textAlign: "center", paddingBottom: 16 }}>
                <Empty pad={14}>No hot picks {want ? `of ${want} ` : ""}in {city} yet. Search above, or mark some.</Empty>
                <Btn sm onClick={onMarkHot}><Flame size={13} /> Mark hot picks</Btn>
              </div>
            )}
          </>
        )}
      </div>
      <div style={{ padding: 10, borderTop: `1px solid ${C.line}`, display: "flex", alignItems: "center", gap: 8 }}>
        <span className="crm-mute" style={{ flex: 1 }}>{picks.length ? `${picks.length} selected` : "Tick the flats to send"}</span>
        <Btn variant="wa" disabled={!picks.length} onClick={onSend}><Send size={14} /> Send{picks.length ? ` ${picks.length}` : ""} on WhatsApp</Btn>
      </div>
    </>
  );
}

const TYPE_WORDS = { call: "Call", whatsapp: "WhatsApp", note: "Note", status: "Status", visit: "Visit", temperature: "Temperature", follow_up: "Follow-up", contacted: "Contacted", shortlist: "Flats", partner: "", system: "" };

/** Everything that happened with one client: the day tapped first, then the rest. */
export function DayHistory({ r, rows, day, days, invById }) {
  const order = [...days.filter((d) => d.key === day), ...days.filter((d) => d.key !== day)].filter((d) => rows.get(d.key)?.length);
  return (
    <div className="ps-pop-body" style={{ padding: "10px 12px 14px" }}>
      <b>{r.c.name || "Client"}</b>
      {order.map((d) => (
        <div key={d.key} style={{ marginTop: 10 }}>
          <div className="ps-sub" style={{ padding: 0 }}>{d.label}</div>
          {rows.get(d.key).map((a) => (
            <div key={a.id} style={{ padding: "6px 0", borderBottom: `1px solid ${C.lineSoft}` }}>
              <div className="crm-mute" style={{ fontSize: 11 }}>
                {[new Date(a.created_at).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" }), byTeam(a) ? a.actor_email.split("@")[0] : a.type === "partner" ? "Broker partner" : "Client / site", TYPE_WORDS[a.type] ?? a.type].filter(Boolean).join(" · ")}
              </div>
              <div style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}><CodeText text={a.body} /></div>
              {flatsIn(a).map((id, i) => {
                const l = invById.get(id);
                return <div key={id} className="crm-dim" style={{ fontSize: 12 }}>{i + 1}. <a href={`/property/${id}`} target="_blank" rel="noreferrer" style={{ color: C.accent }}>{l ? `${flatName(l)} · ${inr(l.rent)}` : id}</a></div>;
              })}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

export function Panel({ title, onClose, children }) {
  return (
    <div role="dialog" aria-label={title} style={{ position: "fixed", inset: 0, zIndex: 80, background: "rgba(16,34,30,.35)", display: "flex", justifyContent: "flex-end" }} onClick={onClose}>
      <div className="crm-drawer" onClick={(e) => e.stopPropagation()} style={{ width: "min(560px, 100%)", height: "100%", background: C.bg, display: "flex", flexDirection: "column", boxShadow: "-12px 0 34px rgba(16,34,30,.18)" }}>
        <div className="crm-colhead"><b style={{ fontSize: 14 }}>{title}</b><Btn sm onClick={onClose}><X size={13} /> Close</Btn></div>
        <div className="crm-scroll" style={{ flex: 1, padding: 12 }}>{children}</div>
      </div>
    </div>
  );
}

const BHK = [["", "All"], ["1", "1 BHK"], ["2", "2 BHK"], ["3", "3 BHK"], ["4", "4+ BHK"]];

/** Mark the flats the Properties dropdown offers: hot ones on top, then every live flat, newest first. */
export function HotPicksPanel({ flats, hot, onHot }) {
  const [q, setQ] = useState("");
  const [bhk, setBhk] = useState("");
  const [max, setMax] = useState(60);
  const live = useMemo(() => (q.trim() ? searchFlats({ flats, query: q, limit: 500 }) : flats.filter((l) => l.status === "published"))
    .filter((l) => !bhk || flatPool(l) === bhk), [flats, q, bhk]);
  const on = live.filter((l) => hot.has(l.property_id));
  const off = live.filter((l) => !hot.has(l.property_id));
  const line = (l) => <FlatLine key={l.property_id} l={l} hot={hot.has(l.property_id)} onHot={() => onHot(l.property_id, !hot.has(l.property_id))} />;
  return (
    <>
      <p className="crm-mute" style={{ margin: "0 0 10px", fontSize: 12 }}>Tap the flame on a flat. It shows in the Properties dropdown of every client who wants that BHK, for the whole team, until it is unmarked or rented out.</p>
      <input className="crm-input" type="search" placeholder="Search area, BHK, rent, ID" aria-label="Search flats" value={q} onChange={(e) => { setQ(e.target.value); setMax(60); }} />
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", margin: "8px 0" }}>{BHK.map(([id, l]) => <Chip key={id} on={bhk === id} onClick={() => { setBhk(id); setMax(60); }}>{l}</Chip>)}</div>
      <div className="ps-sub" style={{ paddingLeft: 0 }}>Hot picks · {on.length}</div>
      {on.length ? on.map(line) : <Empty pad={14}>None marked{bhk || q ? " here" : ""} yet.</Empty>}
      <div className="ps-sub" style={{ paddingLeft: 0 }}>Other live flats · {off.length}</div>
      {off.slice(0, max).map(line)}
      {off.length > max && <div style={{ padding: 10, textAlign: "center" }}><Btn sm onClick={() => setMax((n) => n + 60)}>Show more</Btn></div>}
    </>
  );
}

export function Suggested({ clients, priority, onAdd, signalOf, moveInOf, now }) {
  const list = suggestions({ clients, priorityIds: new Set(priority.map((p) => p.client_id)), signalOf, moveInOf, now });
  if (!list.length) return <Empty>No suggestions right now. New clients join the sheet by themselves.</Empty>;
  return (
    <>
      <p className="crm-mute" style={{ margin: "0 0 10px", fontSize: 12 }}>Not on the sheet, but on fire or hot, active on the site in the last 7 days, or moving in within 30 days.</p>
      <Btn sm variant="primary" onClick={() => onAdd(list.map((x) => x.c.id))}>Add all {list.length}</Btn>
      {list.map(({ c, why }) => (
        <div key={c.id} className="crm-row" style={{ padding: "8px 0" }}>
          <div style={{ minWidth: 0 }}><b>{c.name || "Client"}</b> <BrokerTag phone={c.phone} style={{ display: "inline-block" }} /><div className="crm-dim" style={{ fontSize: 11.5 }}>{why.join(" · ")}</div></div>
          <Btn sm onClick={() => onAdd([c.id])}>Add</Btn>
        </div>
      ))}
    </>
  );
}

export function Today({ touches, shortlists, clients, rows, now }) {
  const open = rows.filter((r) => !r.done);
  const card = scorecard({ touches, shortlists, clients, priorityIds: new Set(rows.map((r) => r.c.id)), now });
  const stats = [["Contacted today", new Set(touches.filter((a) => byTeam(a) && ["whatsapp", "call", "contacted", "status"].includes(a.type) && new Date(a.created_at).toDateString() === new Date(now).toDateString()).map((a) => a.client_id)).size],
    ["Still due today", open.filter((r) => r.due !== "later").length], ["Closed by us today", card.closures]];
  return (
    <>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8, marginBottom: 14 }}>
        {stats.map(([k, v]) => <div key={k} className="crm-card" style={{ padding: 10 }}><div className="crm-label">{k}</div><div style={{ fontSize: 20, fontWeight: 800 }}>{v}</div></div>)}
      </div>
      {card.agents.length === 0 ? <Empty pad={16}>Nobody has logged a call, WhatsApp or list today yet.</Empty> : (
        <table className="crm-table">
          <thead><tr><th>Person</th><th>Clients contacted</th><th>On this sheet</th><th>Clients sent flats</th></tr></thead>
          <tbody>{card.agents.map((a) => <tr key={a.who}><td>{a.who.split("@")[0]}</td><td className="crm-num">{a.contacted}</td><td className="crm-num">{a.priority}</td><td className="crm-num">{a.lists}</td></tr>)}</tbody>
        </table>
      )}
      <p className="crm-mute" style={{ fontSize: 11.5 }}>Updated {relTime(now)}.</p>
    </>
  );
}
