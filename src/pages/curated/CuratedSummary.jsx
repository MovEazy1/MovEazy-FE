/**
 * The end of a curated list, and what its link opens on from then on: the flats
 * they liked, each with its visit (or the times to pick one), "Ask MovEazy to
 * arrange my visits", and the flats they skipped, folded away.
 */
import { useEffect, useMemo, useState } from "react";
import { CalendarCheck, Check, ChevronDown, Heart, MessageCircle } from "lucide-react";
import ThumbImg from "../../components/ThumbImg";
import { coverPhoto } from "../../lib/listingMedia";
import { fetchOpenVisitsFor } from "../../lib/visits";
import { dayLabel, slotLabel, slotsByDay } from "../../lib/visitAds";

const inr = (n) => `₹${Number(n || 0).toLocaleString("en-IN")}`;
const dayOf = (iso) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
const when = (iso) => `${dayLabel(dayOf(iso))}, ${slotLabel(iso)}`;

function visitText(v) {
  if (v.status === "done") return "Visit done";
  if (v.status === "requested" || !v.slot_at) return "Visit asked for. We'll confirm a time.";
  return v.status === "partner" ? `${when(v.slot_at)}. Someone from our team will meet you there.` : when(v.slot_at);
}

function Photo({ listing, onOpen }) {
  const src = coverPhoto([listing.image, ...(listing.images ?? [])]);
  return (
    <button type="button" className="cs-photo" onClick={onOpen} aria-label={`See ${listing.title}`}>
      {src ? <ThumbImg src={src} alt="" /> : null}
    </button>
  );
}

/** Days, then hours; one button books what is picked. */
function SlotPicker({ slots, busy, onBook, onCancel }) {
  const days = useMemo(() => slotsByDay(slots), [slots]);
  const [day, setDay] = useState("");
  const [slot, setSlot] = useState("");
  const shown = days.find((d) => d.day === day) || days[0];
  if (!shown) return <p className="cs-dim">No visit times open right now. Ask MovEazy below and we&apos;ll arrange one.</p>;
  return (
    <div className="cs-pick">
      <div className="cs-days" role="group" aria-label="Pick a day">
        {days.map((d) => (
          <button key={d.day} type="button" aria-pressed={d.day === shown.day} onClick={() => { setDay(d.day); setSlot(""); }}>{dayLabel(d.day)}</button>
        ))}
      </div>
      <div className="cs-times" role="group" aria-label="Pick a time">
        {shown.slots.map((s) => <button key={s} type="button" aria-pressed={s === slot} onClick={() => setSlot(s)}>{slotLabel(s)}</button>)}
      </div>
      <button type="button" className="cs-btn" disabled={!slot || busy} onClick={() => onBook(slot)}>
        {busy ? "Booking…" : slot ? `Book visit: ${when(slot)}` : "Pick a time"}
      </button>
      {onCancel && <button type="button" className="cs-link" onClick={onCancel}>Keep my current time</button>}
    </div>
  );
}

function LikedFlat({ listing, visit, slots, busy, error, onOpen, onBook, onRemove }) {
  const [moving, setMoving] = useState(false);
  useEffect(() => { setMoving(false); }, [visit?.slot_at]);
  const canMove = visit?.status === "booked";
  return (
    <li className="cs-card">
      <div className="cs-row">
        <Photo listing={listing} onOpen={onOpen} />
        <div className="cs-what">
          <b>{listing.monthlyRent ? `${inr(listing.monthlyRent)} / month` : "Rent on request"}</b>
          <span>{[listing.bhk, listing.location].filter(Boolean).join(" in ") || listing.title}</span>
          <div className="cs-links">
            <button type="button" className="cs-link" onClick={onOpen}>See flat</button>
            {!visit && onRemove && <button type="button" className="cs-link cs-link--dim" onClick={onRemove}>Remove</button>}
          </div>
        </div>
      </div>
      {visit && (
        <div className="cs-visit">
          <CalendarCheck size={18} />
          <span><b>{visit.status === "done" ? "" : visit.status === "requested" ? "" : "Visit booked: "}</b>{visitText(visit)}</span>
          {canMove && !moving && <button type="button" className="cs-link" onClick={() => setMoving(true)}>Change</button>}
        </div>
      )}
      {(!visit || moving) && (slots
        ? <SlotPicker slots={slots} busy={busy} onBook={onBook} onCancel={moving ? () => setMoving(false) : null} />
        : <p className="cs-dim">Loading visit times…</p>)}
      {error && <p className="cs-err" role="alert">{error}</p>}
    </li>
  );
}

/**
 * @param {{ busyId, error: { id, text }, asked: { visits, more }, unsaved: boolean }} props
 * `gone`: how many flats they liked that are no longer available.
 */
export default function CuratedSummary({
  firstName, agentName, liked, skipped, visits, gone = 0, busyId, error, asked, unsaved,
  onOpen, onBook, onRemove, onBringBack, onAsk, onRetry,
}) {
  const [slots, setSlots] = useState(null);
  const [showSkipped, setShowSkipped] = useState(false);
  const ids = liked.map((l) => l.id).sort().join(",");
  useEffect(() => {
    if (!ids) return undefined;
    let alive = true;
    const list = ids.split(",");
    fetchOpenVisitsFor(list, { days: 7 }).then((r) => {
      if (alive) setSlots((had) => ({ ...had, ...Object.fromEntries(list.map((id) => [id, (r[id] ?? []).map((s) => s.slot_at)])) }));
    });
    return () => { alive = false; };
  }, [ids]);

  const toVisit = liked.filter((l) => !visits[l.id]);
  return (
    <div className="cs">
      <style>{CSS}</style>
      <header className="cs-top">
        <img src="/moveazy-logo-mint-dark.png" alt="MovEazy" />
        {agentName && <span>Picked by {agentName}</span>}
      </header>
      <main className="cs-col">
        {unsaved && (
          <div className="cs-warn" role="alert">
            <span>Some of your answers aren&apos;t saved yet. Check your internet.</span>
            <button type="button" className="cs-link" onClick={onRetry}>Try again</button>
          </div>
        )}
        <h1>{liked.length ? `${firstName ? `${firstName}, here` : "Here"} ${liked.length === 1 ? "is the flat" : `are the ${liked.length} flats`} you liked` : "None of these felt right?"}</h1>
        <p className="cs-sub">
          {!liked.length ? "Tell us and we'll send you more flats to look at."
            : toVisit.length ? "Pick a visit time for each flat, or ask us to arrange them all."
              : "Your visits are set. We'll keep this page updated."}
        </p>
        {gone > 0 && <p className="cs-dim">{gone === 1 ? "1 flat you liked has" : `${gone} flats you liked have`} been rented out.</p>}

        {liked.length > 0 && (
          <ul className="cs-list">
            {liked.map((l) => (
              <LikedFlat key={l.id} listing={l} visit={visits[l.id]} slots={slots?.[l.id]} busy={busyId === l.id}
                error={error?.id === l.id ? error.text : ""} onOpen={() => onOpen(l)} onBook={(s) => onBook(l, s)} onRemove={() => onRemove(l)} />
            ))}
          </ul>
        )}

        <div className="cs-asks">
          {toVisit.length > 0 && (
            <>
              <button type="button" className="cs-btn cs-btn--wa" onClick={() => onAsk("visits")}><MessageCircle size={19} /> Ask MovEazy to arrange my visits</button>
              {asked.visits && <p className="cs-ok"><Check size={15} /> We have your request. Our team will contact you.</p>}
            </>
          )}
          <button type="button" className={liked.length ? "cs-btn cs-btn--plain" : "cs-btn"} onClick={() => onAsk("more")}>Ask for more flats</button>
          {asked.more && <p className="cs-ok"><Check size={15} /> We&apos;ll send you more flats soon.</p>}
        </div>

        {skipped.length > 0 && (
          <section className="cs-skipped">
            <button type="button" className="cs-link cs-link--dim" aria-expanded={showSkipped} onClick={() => setShowSkipped((v) => !v)}>
              See flats you skipped ({skipped.length}) <ChevronDown size={15} style={{ transform: showSkipped ? "rotate(180deg)" : "none" }} />
            </button>
            {showSkipped && (
              <ul className="cs-list">
                {skipped.map((l) => (
                  <li key={l.id} className="cs-card">
                    <div className="cs-row">
                      <Photo listing={l} onOpen={() => onOpen(l)} />
                      <div className="cs-what">
                        <b>{l.monthlyRent ? `${inr(l.monthlyRent)} / month` : "Rent on request"}</b>
                        <span>{[l.bhk, l.location].filter(Boolean).join(" in ") || l.title}</span>
                        <div className="cs-links">
                          <button type="button" className="cs-link" onClick={() => onOpen(l)}>See flat</button>
                          <button type="button" className="cs-link" onClick={() => onBringBack(l)}><Heart size={13} /> Like it after all</button>
                        </div>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
      </main>
    </div>
  );
}

// The top of this is copied in api/_teamCuratedPrepaint.js: keep them in step.
const CSS = `
.cs{min-height:100dvh;background:#F7FAF8;color:#12211E;font-family:Manrope,system-ui,sans-serif}
.cs *{box-sizing:border-box}
.cs button{font-family:inherit;cursor:pointer}
.cs-top{display:flex;align-items:center;justify-content:space-between;gap:12px;background:#04211D;color:#B9CFCA;padding:12px 16px;height:56px;font-size:12.5px;font-weight:600}
.cs-top img{height:24px;width:auto;display:block}
.cs-top span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cs-col{max-width:560px;margin:0 auto;padding:20px 16px calc(40px + env(safe-area-inset-bottom))}
.cs h1{font:800 23px/1.25 Sora,Manrope,system-ui,sans-serif;margin:0 0 6px;text-wrap:balance}
.cs-sub{margin:0 0 16px;font-size:14.5px;line-height:1.5;color:#4A5B57}
.cs-dim{margin:10px 0 0;font-size:13.5px;line-height:1.5;color:#5F726D}
.cs-list{list-style:none;margin:0;padding:0;display:grid;gap:12px}
.cs-card{background:#fff;border:1px solid #DCE8E5;border-radius:16px;padding:12px;min-width:0}
.cs-row{display:flex;gap:12px}
.cs-photo{flex:none;width:96px;height:84px;border:0;border-radius:11px;overflow:hidden;padding:0;background:#E3ECE9}
.cs-photo img{width:100%;height:100%;object-fit:cover;display:block}
.cs-what{min-width:0;flex:1;display:flex;flex-direction:column;gap:2px}
.cs-what b{font-size:17px;font-weight:800}
.cs-what>span{font-size:13.5px;color:#4A5B57;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cs-links{display:flex;flex-wrap:wrap;gap:4px 18px;margin-top:auto}
.cs-link{display:inline-flex;align-items:center;gap:5px;border:0;background:none;padding:6px 0;font-size:13.5px;font-weight:700;color:#0B6353}
.cs-link--dim{color:#5F726D}
.cs-visit{display:flex;align-items:center;gap:9px;margin-top:12px;background:#E4F6F1;color:#0B6353;border-radius:11px;padding:8px 12px;font-size:13.5px;line-height:1.4;min-height:44px}
.cs-visit svg{flex:none}
.cs-visit span{flex:1;min-width:0}
.cs-pick{margin-top:12px;border-top:1px solid #EDF3F1;padding-top:12px}
.cs-days{display:flex;gap:7px;overflow-x:auto;scrollbar-width:none;margin:0 -12px;padding:0 12px}
.cs-days::-webkit-scrollbar{display:none}
.cs-times{display:grid;grid-template-columns:repeat(auto-fill,minmax(118px,1fr));gap:7px;margin:9px 0 11px}
.cs-days button,.cs-times button{flex:none;border:1.5px solid #DCE8E5;background:#fff;color:#4A5B57;border-radius:10px;padding:10px 12px;font-size:13px;font-weight:700;white-space:nowrap}
.cs-days button[aria-pressed=true]{border-color:#0E7C68;background:#E4F6F1;color:#0B6353}
.cs-times button[aria-pressed=true]{border-color:#0E7C68;background:#0E7C68;color:#fff}
.cs-btn{display:flex;align-items:center;justify-content:center;gap:9px;width:100%;border:0;border-radius:12px;padding:14px;background:#0E7C68;color:#fff;font-size:15px;font-weight:700}
.cs-btn:disabled{background:#E3ECE9;color:#5F726D;cursor:default}
.cs-btn--wa{background:#04211D}
.cs-btn--plain{background:#fff;color:#12211E;border:1.5px solid #DCE8E5}
.cs-asks{display:grid;gap:10px;margin-top:18px}
.cs-ok{display:flex;align-items:center;gap:6px;margin:0;font-size:13.5px;font-weight:600;color:#0B6353}
.cs-err{margin:10px 0 0;font-size:13.5px;font-weight:600;color:#B23520}
.cs-warn{display:flex;align-items:center;gap:12px;justify-content:space-between;background:#FFEDD5;color:#9A3412;border-radius:12px;padding:8px 14px;margin-bottom:16px;font-size:13.5px;font-weight:600}
.cs-warn .cs-link{color:#9A3412;text-decoration:underline;flex:none}
.cs-skipped{margin-top:22px}
.cs-skipped .cs-list{margin-top:8px}
.cs button:focus-visible{outline:3px solid #5EEAD4;outline-offset:2px}
`;
