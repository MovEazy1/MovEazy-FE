/**
 * The moved-in page — what a client sees once the CRM marks them closed.
 * Mounted two ways: on the signed-in tenant home (token null) and at
 * /moved-in/:token, the WhatsApp link that works signed out.
 *
 *   1. Welcome (Closed by us) / Glad you found a home (Closed outside)
 *   2. Your flat — Closed by us only: building, rent, owner contact
 *   3. Feedback — three 1–5 ratings, the partner broker when one handled it,
 *      who they would recommend, why not MovEazy (Closed outside), a comment.
 *      Once, then locked (the CRM can reopen it).
 *   4. Rent agreement — opens /rent with the request form prefilled
 *   5. Refer a friend — ₹1,000 to them, ₹1,000 off for the friend
 *   6. List your old flat — ₹5,000 when it closes through us
 */
import FlatCode from "../../components/FlatCode";
import { useState } from "react";
import { Check, ChevronRight, Copy, FileSignature, Gift, Home, MessageCircle, Phone as PhoneIcon, Star } from "lucide-react";
import {
  LOST_REASONS, RATINGS, RECOMMEND, REFERRAL_AMOUNT, lostLabel, recommendLabel, referralShareText, referralUrl,
  saveReferralUpi, stashRentPrefill, submitFeedback, validateFeedback,
} from "../../lib/movedIn";

const inr = (n) => (n == null || n === "" ? "" : `₹${Number(n).toLocaleString("en-IN")}`);
const dateLabel = (d) => (d ? new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "");
const waNumber = (p) => { const d = String(p || "").replace(/\D/g, ""); return d.length === 10 ? `91${d}` : d; };

function Stars({ value, onChange, label, error }) {
  return (
    <div className={`mi-q ${error ? "mi-q--err" : ""}`}>
      <p className="mi-qt">{label}</p>
      <div className="mi-stars" role="radiogroup" aria-label={label}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" role="radio" aria-checked={value === n} aria-label={`${n} of 5`}
            className={`mi-star ${value >= n ? "on" : ""}`} onClick={() => onChange(n)}>
            <Star size={30} strokeWidth={1.8} fill={value >= n ? "currentColor" : "none"} />
          </button>
        ))}
        <span className="mi-star-n">{value ? `${value}/5` : ""}</span>
      </div>
    </div>
  );
}

function Picks({ options, value, onChange, label, error }) {
  return (
    <div className={`mi-q ${error ? "mi-q--err" : ""}`}>
      <p className="mi-qt">{label}</p>
      <div className="mi-picks">
        {options.map((o) => (
          <button key={o.id} type="button" className={`mi-pick ${value === o.id ? "on" : ""}`} aria-pressed={value === o.id} onClick={() => onChange(o.id)}>
            {value === o.id && <Check size={15} />} {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function FeedbackCard({ data, token, onDone }) {
  const outside = data.status === "closed_outside";
  const partner = data.partner;
  const [f, setF] = useState({ comment: "", lost_other: "" });
  const [errs, setErrs] = useState([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const set = (k, v) => { setF((p) => ({ ...p, [k]: v })); setErrs((e) => e.filter((x) => x !== k)); };

  if (!data.can_submit && data.feedback) {
    const fb = data.feedback;
    return (
      <section className="mi-card">
        <p className="mi-kicker">Your feedback</p>
        <h2 className="mi-h">Thank you{data.first_name !== "A friend" ? `, ${data.first_name}` : ""}! 💚</h2>
        <ul className="mi-given">
          {RATINGS.map((r) => <li key={r.id}><span>{r.label.replace(/^How would you rate us on /, "").replace(/\?$/, "")}</span><b>{fb[r.id]}/5</b></li>)}
          {fb.partner_rating && <li><span>{partner?.name || "Partner broker"}</span><b>{fb.partner_rating}/5</b></li>}
          <li><span>Would recommend</span><b>{recommendLabel(fb.recommend)}</b></li>
          {fb.lost_reason && <li><span>Why not MovEazy</span><b>{fb.lost_reason === "other" ? fb.lost_other || "Other" : lostLabel(fb.lost_reason)}</b></li>}
        </ul>
        {fb.comment && <p className="mi-quote">“{fb.comment}”</p>}
      </section>
    );
  }

  const submit = async () => {
    const e = validateFeedback(f, { outside, hasPartner: !!partner });
    setErrs(e);
    if (e.length) { setMsg("Please answer the highlighted questions."); return; }
    setBusy(true); setMsg("");
    try {
      await submitFeedback(token, {
        speed: f.speed, coordination: f.coordination, understanding: f.understanding,
        partner_rating: partner ? f.partner_rating : null, recommend: f.recommend,
        lost_reason: outside ? f.lost_reason : "", lost_other: f.lost_other, comment: f.comment,
      });
      onDone();
    } catch (err) {
      setMsg(err?.message || "Could not send. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="mi-card" id="feedback">
      <p className="mi-kicker">1 minute</p>
      <h2 className="mi-h">How did we do?</h2>
      {RATINGS.map((r) => <Stars key={r.id} label={r.label} value={f[r.id]} onChange={(v) => set(r.id, v)} error={errs.includes(r.id)} />)}
      {partner && (
        <Stars label={`How would you rate ${partner.name}, the partner broker who helped you?`} value={f.partner_rating}
          onChange={(v) => set("partner_rating", v)} error={errs.includes("partner_rating")} />
      )}
      <Picks label="In future, if anyone asks which platform you'd recommend for house hunting:" options={RECOMMEND}
        value={f.recommend} onChange={(v) => set("recommend", v)} error={errs.includes("recommend")} />
      {outside && (
        <>
          <Picks label="Why didn't you go with a MovEazy flat?" options={LOST_REASONS}
            value={f.lost_reason} onChange={(v) => set("lost_reason", v)} error={errs.includes("lost_reason")} />
          {f.lost_reason === "other" && (
            <input className={`mi-input ${errs.includes("lost_other") ? "mi-input--err" : ""}`} value={f.lost_other} maxLength={300}
              placeholder="Tell us in a few words" onChange={(e) => set("lost_other", e.target.value)} />
          )}
        </>
      )}
      <div className="mi-q">
        <p className="mi-qt">Anything we could do better? <span className="mi-opt">Optional</span></p>
        <textarea className="mi-input" rows={3} maxLength={1000} value={f.comment} onChange={(e) => set("comment", e.target.value)} />
      </div>
      {msg && <p className="mi-msg">{msg}</p>}
      <button type="button" className="mi-btn mi-btn--primary" disabled={busy} onClick={submit}>{busy ? "Sending…" : "Send feedback"}</button>
    </section>
  );
}

function FlatCard({ flat, closedAt }) {
  const name = flat.building || flat.title || [flat.flat_type, flat.area].filter(Boolean).join(" in ") || "Your flat";
  const sub = [flat.flat_type, flat.furnishing, flat.area].filter((x) => x && x !== name).join(" · ");
  return (
    <section className="mi-card mi-flat">
      <p className="mi-kicker"><Home size={13} /> Your flat</p>
      <h2 className="mi-h">{name}</h2>
      {sub && <p className="mi-sub">{sub}</p>}
      <dl className="mi-dl">
        {flat.rent != null && <div><dt>Rent</dt><dd>{inr(flat.rent)}<small>/month</small></dd></div>}
        {closedAt && <div><dt>Closed on</dt><dd>{dateLabel(closedAt)}</dd></div>}
        {flat.property_id && <div><dt>Flat code</dt><dd><FlatCode id={flat.property_id} /></dd></div>}
      </dl>
      {flat.owner_phone && (
        <div className="mi-owner">
          <div><span>Owner contact</span><b>{flat.owner_name || "Owner"}</b></div>
          <a className="mi-ic" href={`tel:${flat.owner_phone}`} aria-label="Call the owner"><PhoneIcon size={18} /></a>
          <a className="mi-ic" href={`https://wa.me/${waNumber(flat.owner_phone)}`} target="_blank" rel="noreferrer" aria-label="WhatsApp the owner"><MessageCircle size={18} /></a>
        </div>
      )}
    </section>
  );
}

function ReferCard({ data, token, onDone }) {
  const ref = data.referral || {};
  const [copied, setCopied] = useState(false);
  const [upi, setUpi] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  if (!ref.code) return null;
  const url = referralUrl(ref.code);
  const share = `https://wa.me/?text=${encodeURIComponent(referralShareText(data.first_name, ref.code))}`;
  const copy = async () => { try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch { /* ignore */ } };
  const saveUpi = async () => {
    setBusy(true); setMsg("");
    try { await saveReferralUpi(token, upi); onDone(); } catch (e) { setMsg(e?.message || "Could not save."); } finally { setBusy(false); }
  };
  const amt = inr(REFERRAL_AMOUNT);

  return (
    <section className="mi-card mi-refer">
      <span className="mi-badge"><Gift size={13} /> {amt} + {amt}</span>
      <p className="mi-kicker">Refer a friend</p>
      <h2 className="mi-h">Get {amt} cash for every friend who takes a flat through us</h2>
      <p className="mi-sub">Your friend gets {amt} off the MovEazy brokerage too. Share your link: when they find their home with us, you get paid.</p>
      <div className="mi-row">
        <a className="mi-btn mi-btn--wa" href={share} target="_blank" rel="noreferrer"><MessageCircle size={17} /> Share on WhatsApp</a>
        <button type="button" className="mi-btn" onClick={copy}>{copied ? <><Check size={16} /> Copied</> : <><Copy size={16} /> Copy link</>}</button>
      </div>
      {ref.joined > 0 && (
        <div className="mi-refstat">
          <b>{ref.joined} friend{ref.joined === 1 ? "" : "s"} joined · {ref.moved_in} moved in · {inr(ref.earned)} earned</b>
          {ref.earned > 0 && <span>{inr(ref.paid)} paid{ref.pending > 0 ? ` · ${inr(ref.pending)} on its way` : ""}</span>}
          <ul>{(ref.friends || []).map((fr, i) => <li key={i}>{fr.first_name} <em>{fr.paid ? "Paid ✓" : fr.moved_in ? "Moved in" : "Searching"}</em></li>)}</ul>
        </div>
      )}
      {ref.needs_upi && (
        <div className="mi-upi">
          <p className="mi-qt">A friend moved in! Add your UPI ID to get your {amt}.</p>
          <div className="mi-row">
            <input className="mi-input" value={upi} placeholder="name@bank" autoCapitalize="none" onChange={(e) => setUpi(e.target.value)} />
            <button type="button" className="mi-btn mi-btn--primary" disabled={busy || !upi.trim()} onClick={saveUpi}>{busy ? "Saving…" : "Save"}</button>
          </div>
          {msg && <p className="mi-msg">{msg}</p>}
        </div>
      )}
      {!ref.needs_upi && ref.upi && ref.pending > 0 && <p className="mi-sub">We'll pay {inr(ref.pending)} to {ref.upi}.</p>}
    </section>
  );
}

export default function MovedIn({ data, token = null, onReload, onList }) {
  const outside = data.status === "closed_outside";
  const first = data.first_name !== "A friend" ? data.first_name : "";
  const rent = () => {
    stashRentPrefill(data.rent_prefill);
    window.location.assign("/rent");
  };
  const list = () => (onList ? onList() : window.location.assign("/list-my-flat"));

  return (
    <div className="mi">
      <style>{CSS}</style>
      <header className="mi-hero">
        <div className="mi-col">
          <p className="mi-hello">{outside ? "Glad you found a home" : "Welcome home"}{first ? `, ${first}` : ""} {outside ? "🏡" : "🎉"}</p>
          <h1 className="mi-title">{outside ? "Help us get better" : "You've moved in!"}</h1>
          <p className="mi-lede">{outside
            ? "Tell us how we did, sort your rent agreement, and earn when friends find a flat with us."
            : "Your flat, your rent agreement, and a thank-you for every friend you send our way, all in one place."}</p>
          {data.can_submit && <a className="mi-jump" href="#feedback">Rate us in 1 minute <ChevronRight size={16} /></a>}
        </div>
      </header>

      <div className="mi-col mi-stack">
        {!outside && data.flat && <FlatCard flat={data.flat} closedAt={data.closed_at} />}
        <FeedbackCard data={data} token={token} onDone={onReload} />

        <section className="mi-card mi-rent">
          <p className="mi-kicker"><FileSignature size={13} /> Rent agreement</p>
          <h2 className="mi-h">Get your rent agreement</h2>
          <p className="mi-sub">Prepared by a MovEazy-verified local vendor, stamped, and e-signed by you and the owner. We fill in what we already know.</p>
          <button type="button" className="mi-btn mi-btn--primary" onClick={rent}>Start rent agreement <ChevronRight size={16} /></button>
        </section>

        <ReferCard data={data} token={token} onDone={onReload} />

        <button type="button" className="mi-card mi-list" onClick={list}>
          <span className="mi-list-ic"><Home size={20} /></span>
          <span className="mi-list-t"><b>List your old flat</b><em>Moving out of a place? Earn ₹5,000 when it's rented through MovEazy.</em></span>
          <ChevronRight size={20} />
        </button>
      </div>
    </div>
  );
}

const CSS = `
.mi { --ink:#04211D; --teal:#0E7C68; --mint:#5EEAD4; --gold:#F5C451; --cream:#F4F2ED; --line:#E4E1DA; --dim:#5D6B67;
  background: var(--cream); color: var(--ink); min-height: 100vh; padding-bottom: 48px; font-family: inherit; }
.mi-col { max-width: 560px; margin: 0 auto; padding: 0 16px; box-sizing: border-box; }
.mi-hero { padding: 26px 0 22px; background: radial-gradient(90% 70% at 100% 0%, rgba(94,234,212,.28), transparent 60%), var(--cream); }
.mi-hello { margin: 0; font-size: 15px; font-weight: 700; color: var(--teal); }
.mi-title { margin: 4px 0 8px; font-size: 32px; line-height: 1.08; letter-spacing: -.035em; font-weight: 800; }
.mi-lede { margin: 0; font-size: 15px; line-height: 1.5; color: var(--dim); }
.mi-jump { display: inline-flex; align-items: center; gap: 4px; margin-top: 14px; font-weight: 800; font-size: 14px; color: var(--ink); text-decoration: none;
  background: var(--mint); padding: 10px 14px; border-radius: 99px; }
.mi-stack { display: grid; gap: 14px; }
.mi-card { position: relative; background: #fff; border: 1px solid var(--line); border-radius: 22px; padding: 18px; box-sizing: border-box; width: 100%; text-align: left; }
.mi-kicker { display: flex; align-items: center; gap: 6px; margin: 0; font-size: 11.5px; font-weight: 800; letter-spacing: .1em; text-transform: uppercase; color: var(--teal); }
.mi-h { margin: 6px 0 4px; font-size: 21px; line-height: 1.2; letter-spacing: -.02em; font-weight: 800; }
.mi-sub { margin: 0 0 12px; font-size: 14px; line-height: 1.5; color: var(--dim); }
.mi-q { margin-top: 16px; padding: 2px 0; border-radius: 12px; }
.mi-q--err { box-shadow: 0 0 0 2px #F2B8B5; padding: 8px; }
.mi-qt { margin: 0 0 8px; font-size: 15px; font-weight: 700; line-height: 1.35; }
.mi-opt { font-weight: 600; font-size: 12px; color: var(--dim); }
.mi-stars { display: flex; align-items: center; gap: 4px; }
.mi-star { border: 0; background: none; padding: 4px; cursor: pointer; color: #CFCAC0; line-height: 0; border-radius: 8px; }
.mi-star.on { color: var(--gold); }
.mi-star:focus-visible { outline: 2px solid var(--teal); }
.mi-star-n { margin-left: 6px; font-weight: 800; color: var(--dim); font-size: 14px; }
.mi-picks { display: flex; flex-wrap: wrap; gap: 8px; }
.mi-pick { font: inherit; display: inline-flex; align-items: center; gap: 5px; border: 1px solid var(--line); background: #FAF9F6; color: var(--ink);
  padding: 10px 14px; border-radius: 99px; font-size: 14px; font-weight: 600; cursor: pointer; }
.mi-pick.on { background: var(--ink); color: #fff; border-color: var(--ink); }
.mi-input { font: inherit; width: 100%; box-sizing: border-box; border: 1px solid var(--line); border-radius: 12px; padding: 11px 12px; font-size: 15px; background: #FAF9F6; color: var(--ink); }
.mi-input--err { border-color: #D9534F; }
textarea.mi-input { resize: vertical; }
.mi-msg { margin: 10px 0 0; color: #B42318; font-size: 13.5px; font-weight: 600; }
.mi-btn { font: inherit; display: inline-flex; align-items: center; justify-content: center; gap: 6px; border: 1px solid var(--line); background: #fff; color: var(--ink);
  padding: 12px 16px; border-radius: 14px; font-size: 15px; font-weight: 800; cursor: pointer; text-decoration: none; }
.mi-btn--primary { background: var(--ink); color: #fff; border-color: var(--ink); margin-top: 16px; width: 100%; }
.mi-btn--primary:disabled { opacity: .55; cursor: default; }
.mi-row .mi-btn--primary { margin-top: 0; width: auto; }
.mi-btn--wa { background: #25D366; color: #04211D; border-color: #25D366; }
.mi-row { display: flex; gap: 8px; flex-wrap: wrap; }
.mi-row .mi-input { flex: 1; min-width: 0; }
.mi-given { list-style: none; margin: 12px 0 0; padding: 0; display: grid; gap: 8px; }
.mi-given li { display: flex; justify-content: space-between; gap: 12px; font-size: 14.5px; border-bottom: 1px dashed var(--line); padding-bottom: 8px; }
.mi-given li span { color: var(--dim); text-transform: capitalize; }
.mi-quote { margin: 12px 0 0; font-style: italic; color: var(--dim); }
.mi-dl { display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: 10px; margin: 6px 0 0; }
.mi-dl div { background: #F6F4EF; border-radius: 14px; padding: 10px 12px; }
.mi-dl dt { font-size: 11.5px; font-weight: 700; color: var(--dim); text-transform: uppercase; letter-spacing: .05em; }
.mi-dl dd { margin: 3px 0 0; font-size: 16px; font-weight: 800; }
.mi-dl small { font-size: 12px; font-weight: 600; color: var(--dim); }
.mi-owner { display: flex; align-items: center; gap: 8px; margin-top: 12px; padding-top: 12px; border-top: 1px solid var(--line); }
.mi-owner > div { flex: 1; min-width: 0; }
.mi-owner span { display: block; font-size: 12px; color: var(--dim); font-weight: 700; }
.mi-owner b { font-size: 15.5px; }
.mi-ic { width: 42px; height: 42px; border-radius: 12px; display: grid; place-items: center; background: #E4F6F1; color: var(--teal); flex: none; }
.mi-refer { background: radial-gradient(120% 120% at 100% 0%, #0E4B42 0%, #04211D 70%); color: #F1F6F4; border: 0; }
.mi-refer .mi-kicker { color: var(--mint); }
.mi-refer .mi-sub { color: #A9C2BC; }
.mi-refer .mi-btn:not(.mi-btn--wa):not(.mi-btn--primary) { background: rgba(255,255,255,.08); color: #fff; border-color: rgba(255,255,255,.18); }
.mi-refer .mi-btn--primary { background: var(--mint); color: var(--ink); border-color: var(--mint); }
.mi-refer .mi-input { background: rgba(255,255,255,.08); border-color: rgba(255,255,255,.2); color: #fff; }
.mi-refer .mi-msg { color: #FFB4AB; }
.mi-badge { position: absolute; top: 14px; right: 14px; display: inline-flex; align-items: center; gap: 4px; font-size: 11.5px; font-weight: 800; color: #6B4A06;
  background: linear-gradient(180deg, #FCDC85, var(--gold)); padding: 5px 9px; border-radius: 99px; }
.mi-refer .mi-h { padding-right: 90px; color: #fff; }
.mi-h { color: var(--ink); }
.mi-refstat { margin-top: 14px; padding: 12px; border-radius: 14px; background: rgba(255,255,255,.06); font-size: 14px; }
.mi-refstat > span { display: block; color: #A9C2BC; margin-top: 2px; }
.mi-refstat ul { list-style: none; margin: 8px 0 0; padding: 0; display: grid; gap: 4px; }
.mi-refstat li { display: flex; justify-content: space-between; }
.mi-refstat em { font-style: normal; color: var(--mint); font-weight: 700; }
.mi-upi { margin-top: 14px; }
.mi-list { display: flex; align-items: center; gap: 12px; cursor: pointer; font: inherit; color: inherit; }
.mi-list-ic { width: 46px; height: 46px; border-radius: 14px; display: grid; place-items: center; background: #FFF3D1; color: #8A6419; flex: none; }
.mi-list-t { flex: 1; }
.mi-list-t b { display: block; font-size: 16.5px; }
.mi-list-t em { display: block; font-style: normal; font-size: 13.5px; color: var(--dim); margin-top: 2px; line-height: 1.4; }
`;
