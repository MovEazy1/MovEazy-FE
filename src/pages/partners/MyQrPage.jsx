/**
 * My QR — the broker's poster and what it brings in.
 *
 * Three poster designs, all printable as an A4 PDF: To-Let (the default — the
 * red street poster with their number, the QR and their rating), their
 * profile beside the QR, or "Looking for a Premium Home?" over a big QR. The photo they upload
 * goes on both, and on the storefront the QR opens (moveazy.co.in/b/<code>).
 * Below: visitors and QR scans this week, and who liked which flat — with the
 * tenant's number, since the storefront told them it would be shared.
 *
 * On top, two lines on what the poster does and "How it works" in five steps;
 * once they've downloaded a poster, the steps move to the bottom of the page
 * (partner_storefronts.poster_downloaded_at, partner_qr_leads.sql).
 */
import { flatHeadingWithArea } from "../../lib/flatHeading";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { BarChart3, Bell, CalendarCheck, Camera, Download, ExternalLink, Heart, MapPin, Phone, Plus, QrCode, ScanLine, Search, Star, Trash2, UserRound, X } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { usePartner } from "./PartnerApp";
import { Avatar, Chip, Loading, TopBar, WhatsAppIcon, formatPhone, toast } from "./partnerUi";
import ShareOptions from "./ShareOptions";
import { useAreaCityTag, useLocalities, usePartnerCitiesLabel } from "./useLocalities";
import { noAreaMatch, searchAreas } from "../../lib/areaSearch";
import { SmartListingImage } from "./partnerMedia";
import { contactPhone, friendlyError, inr, pp, telLink, waLink } from "../../lib/partners";
import ContactNumberSheet from "./ContactNumberSheet";
import {
  addPosterSpot, fetchInsights, fetchMyRating, fetchMyStorefront, removePosterSpot, removeStorefrontPhoto, storefrontDisplay, storefrontUrl, uploadStorefrontPhoto,
} from "../../lib/storefront";
import { POSTER_DESIGNS, drawPoster, loadImage, posterFontsReady, posterPdf } from "../../lib/qrPoster";
import logoOnDark from "../../assets/logo/moveazy-logo-mint-dark.png";
import logoOnLight from "../../assets/logo/moveazy-logo-mint-light.png";
import { posterDownloaded } from "../../lib/qrLeads";

const STEPS = [
  [MapPin, "Stick your poster on hotspots", "Society gates, cafés, PG notice boards, tea stalls — wherever tenants look."],
  [ScanLine, "Tenants scan your poster", "The QR opens your page with your photo, rating and number."],
  [UserRound, "You get their contact details", "Everyone who signs in on your page lands in My leads with a QR mark — name, number and what they're looking for."],
  [CalendarCheck, "They see all your live flats", "Every flat you have live, always up to date — and they can tap Schedule visit on any of them."],
  [Bell, "You get a notification", "\"A tenant wants to visit your flat\" — with the flat and their number, so you can call straight away."],
];

/** The five steps, from sticking the poster to the visit request. */
function HowItWorks() {
  return (
    <div className="pz-section">
      <h2>How it works</h2>
      <ol className="myqr-steps">
        {STEPS.map(([Icon, title, body], i) => (
          <li key={title}>
            <span className="myqr-step-n" aria-hidden><Icon size={17} /></span>
            <span><b>Step {i + 1}: {title}</b><span>{body}</span></span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function ago(iso) {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  const d = Math.round(s / 86400);
  return d === 1 ? "Yesterday" : `${d} days ago`;
}

export default function MyQrPage() {
  const { user } = useAuth();
  const { me, reloadMe, byId } = usePartner() || {};
  const named = (r) => flatHeadingWithArea({ ...r, title: byId?.get(r.property_id)?.title });
  const partner = me?.partner || {};
  const [sf, setSf] = useState(null);
  const [err, setErr] = useState("");
  const [design, setDesign] = useState("tolet");
  const [shownRating, setShownRating] = useState(null);
  const [numberOpen, setNumberOpen] = useState(false);
  // Has a poster been downloaded? "How it works" sits on top until then. undefined while checking.
  const [downloadedAt, setDownloadedAt] = useState(undefined);
  useEffect(() => { posterDownloaded(false).then((at) => setDownloadedAt(at || null), () => setDownloadedAt(null)); }, []);
  // The poster carries their primary contact number (a second one, if they made it primary).
  const contact = contactPhone(partner);
  const [photoSrc, setPhotoSrc] = useState("");
  const [busy, setBusy] = useState("");
  const canvasRef = useRef(null);
  const fileRef = useRef(null);

  const load = useCallback(async () => {
    try {
      const d = await fetchMyStorefront();
      setSf(d);
      setErr("");
      return d;
    } catch (e) {
      setErr(friendlyError(e, "Could not load your QR."));
      return null;
    }
  }, []);

  useEffect(() => {
    load().then((d) => { if (d?.photo_url) setPhotoSrc((cur) => cur || d.photo_url); });
    fetchMyRating().then((r) => setShownRating(r?.rating ?? null), () => {});
  }, [load]);

  // Poster spots: one QR per place a poster is pasted, so scans can be counted by area.
  const localities = useLocalities();
  const [spots, setSpots] = useState([]);
  const [spot, setSpot] = useState("");
  const [adding, setAdding] = useState(false);
  const [spotArea, setSpotArea] = useState("");
  const [spotQ, setSpotQ] = useState("");
  const [spotLabel, setSpotLabel] = useState("");
  const loadSpots = useCallback(() => fetchInsights().then((d) => setSpots(d?.spots || []), () => {}), []);
  useEffect(() => { loadSpots(); }, [loadSpots]);
  const spotMatches = useMemo(() => searchAreas(spotQ, localities, { limit: 8 }), [spotQ, localities]);
  const cityTag = useAreaCityTag();
  const citiesLabel = usePartnerCitiesLabel();
  const saveSpot = async () => {
    if (!spotArea) { toast("Pick the area.", "error"); return; }
    try {
      const s2 = await addPosterSpot(spotArea, spotLabel);
      await loadSpots();
      setSpot(s2.code);
      setAdding(false);
      setSpotArea("");
      setSpotLabel("");
      toast(`Poster for ${s2.area} ready — download it below`);
    } catch (ex) {
      toast(friendlyError(ex, "Could not add the spot."), "error");
    }
  };
  const dropSpot = async (id) => {
    try { await removePosterSpot(id); setSpot(""); await loadSpots(); } catch (ex) { toast(friendlyError(ex), "error"); }
  };
  const currentSpot = spots.find((x) => x.code === spot);

  const posterData = useCallback(async () => {
    const [photo, logo, logoLight] = await Promise.all([loadImage(photoSrc), loadImage(logoOnDark), loadImage(logoOnLight), posterFontsReady()]);
    return {
      broker: {
        name: partner.name, agency: partner.agency, phone: partner.phone,
        // To-Let shows the rating MovEazy sets until 10 tenants have rated; the others, tenants' ratings only.
        rating: design === "tolet" ? shownRating : sf?.rating, ratings: sf?.ratings,
      },
      contact,
      logoLight,
      url: storefrontUrl(sf.code, { qr: true, spot }),
      displayUrl: storefrontDisplay(sf.code),
      photo,
      logo,
    };
  }, [photoSrc, partner.name, partner.agency, partner.phone, sf, spot, design, shownRating, contact]);

  // The preview: the same drawing the PDF gets, smaller.
  useEffect(() => {
    if (!sf?.code || !canvasRef.current) return undefined;
    let alive = true;
    posterData().then((data) => { if (alive && canvasRef.current) drawPoster(canvasRef.current, design, data, 0.9); });
    return () => { alive = false; };
  }, [sf?.code, design, posterData]);

  const pickPhoto = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!/^image\//.test(file.type)) { toast("Pick a photo (JPG or PNG).", "error"); return; }
    const local = URL.createObjectURL(file);
    const before = photoSrc;
    setPhotoSrc(local);
    setBusy("photo");
    try {
      await uploadStorefrontPhoto(user?.id, file);
      await load();
      toast("Photo added");
    } catch (ex) {
      setPhotoSrc(before);
      toast(friendlyError(ex, "Could not upload that photo."), "error");
    } finally {
      setBusy("");
    }
  };

  const removePhoto = async () => {
    setBusy("photo");
    try {
      await removeStorefrontPhoto();
      setPhotoSrc("");
      await load();
    } catch (ex) {
      toast(friendlyError(ex, "Could not remove the photo."), "error");
    } finally {
      setBusy("");
    }
  };

  const download = async () => {
    setBusy("pdf");
    try {
      const blob = await posterPdf(design, await posterData());
      if (!downloadedAt) posterDownloaded(true).then((at) => setDownloadedAt(at || new Date().toISOString()), () => {});
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `MovEazy-QR-${design === "premium" ? "premium-home" : design === "tolet" ? "to-let" : "profile"}-${currentSpot ? currentSpot.area.replace(/\W+/g, "-") : sf.code}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    } catch (ex) {
      toast(friendlyError(ex, "Could not make the PDF."), "error");
    } finally {
      setBusy("");
    }
  };


  if (!sf && !err) return <><TopBar title="My QR poster" back /><Loading /></>;
  if (!sf) {
    return (
      <>
        <TopBar title="My QR poster" back />
        <div className="pz-pad"><div className="pz-section">{err} <button type="button" className="pz-btn pz-btn--sm" onClick={load}>Try again</button></div></div>
      </>
    );
  }

  const days = sf.by_day || [];
  const peak = Math.max(1, ...days.map((d) => d.views));

  return (
    <>
      <TopBar title="My QR poster" back />
      <div className="pz-pad">
        <div className="myqr-intro">
          <b>Stick your AI-managed To-Let posters.</b>
          <span>Tenants scan the poster and see all your live inventory — and you get their number.</span>
        </div>
        {downloadedAt === null && <HowItWorks />}

        <div className="pz-section" style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", textAlign: "center", padding: 10 }}>
          {[["Visitors", sf.visitors_week, "this week"], ["QR scans", sf.scans_week, "this week"], ["Likes", sf.likes_total, "all time"]].map(([k, v, s]) => (
            <div key={k}><div style={{ fontSize: 22, fontWeight: 800 }}>{v ?? 0}</div><div className="pz-meta">{k}<span style={{ display: "block", fontSize: 11 }}>{s}</span></div></div>
          ))}
        </div>

        <div className="pz-section">
          <h2>Last 7 days <span className="pz-meta" style={{ fontWeight: 500 }}><i className="myqr-key" /> QR scans <i className="myqr-key myqr-key--v" /> visitors</span></h2>
          <div className="myqr-bars">
            {days.map((d) => (
              <div key={d.day} className="myqr-bar" title={`${d.views} visitors, ${d.scans} from the QR`}>
                <div className="myqr-col" style={{ height: `${(d.views / peak) * 100}%` }}>
                  <div className="myqr-scan" style={{ height: d.views ? `${(d.scans / d.views) * 100}%` : 0 }} />
                </div>
                <span>{new Date(`${d.day}T00:00:00`).toLocaleDateString("en-IN", { weekday: "narrow" })}</span>
              </div>
            ))}
          </div>
          <p className="pz-hint" style={{ margin: "10px 0 0", display: "flex", flexWrap: "wrap", alignItems: "center", gap: "2px 12px" }}>
            <span>{Number(sf.visitors) || 0} visitors all time</span>
            {Number(sf.ratings) > 0 && (
              <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                <Star size={12} fill="#E4B659" color="#E4B659" /> {Number(sf.rating).toFixed(1)} from {sf.ratings} rating{Number(sf.ratings) === 1 ? "" : "s"}
              </span>
            )}
          </p>
        </div>

        <div className="pz-section">
          <h2>Your poster</h2>
          <div className="myqr-designs" role="radiogroup" aria-label="Poster design">
            {POSTER_DESIGNS.map((d) => (
              <button key={d.id} type="button" role="radio" aria-checked={design === d.id} className={`myqr-design${design === d.id ? " on" : ""}`} onClick={() => setDesign(d.id)}>
                <span className={`myqr-thumb myqr-thumb--${d.id}`} aria-hidden><QrCode size={16} /></span>
                <span><b>{d.label}</b><small>A4 {d.orientation}</small></span>
              </button>
            ))}
          </div>
          <span className="pz-label" style={{ marginTop: 14 }}><MapPin size={14} style={{ verticalAlign: -2 }} /> Where will you paste it?</span>
          <div className="pz-chips">
            <Chip on={!spot} onClick={() => setSpot("")}>Anywhere</Chip>
            {spots.map((x) => (
              <Chip key={x.id} on={spot === x.code} onClick={() => setSpot(x.code)}>
                {x.area}{x.label ? ` · ${x.label}` : ""} <span style={{ opacity: 0.6 }}>{x.scans}</span>
              </Chip>
            ))}
            <Chip soft onClick={() => setAdding((v) => !v)}><Plus size={14} /> Add a spot</Chip>
          </div>
          {adding && (
            <div className="myqr-spot">
              <div className="pz-chips">
                {[...new Set([spotArea, ...(partner.operational_areas || []), "HSR Layout", "Koramangala", "Bellandur", "BTM Layout"])].filter(Boolean).slice(0, 8).map((a) => (
                  <Chip key={a} on={spotArea === a} onClick={() => setSpotArea(a)}>{a}</Chip>
                ))}
              </div>
              <div className="pz-search" style={{ marginTop: 8 }}>
                <Search size={17} />
                <input className="pz-input" placeholder="Search another area" value={spotQ} onChange={(e) => setSpotQ(e.target.value)} aria-label="Search areas"
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (spotMatches[0]) { setSpotArea(spotMatches[0]); setSpotQ(""); } } }} />
              </div>
              {spotMatches.length > 0 && <div className="pz-chips" style={{ marginTop: 8 }}>{spotMatches.map((a) => <Chip key={a} onClick={() => { setSpotArea(a); setSpotQ(""); }}>+ {a}{cityTag(a) ? ` · ${cityTag(a)}` : ""}</Chip>)}</div>}
              {spotQ.trim().length >= 2 && spotMatches.length === 0 && <p className="pz-hint">{noAreaMatch(spotQ, citiesLabel)}</p>}
              <input className="pz-input" style={{ marginTop: 8 }} placeholder="Label (optional) — e.g. 27th Main gate, Chai Point" value={spotLabel} onChange={(e) => setSpotLabel(e.target.value)} maxLength={80} />
              <div className="pz-actions">
                <button type="button" className="pz-btn pz-btn--primary" onClick={saveSpot} disabled={!spotArea}>Save spot</button>
                <button type="button" className="pz-btn" onClick={() => setAdding(false)}>Cancel</button>
              </div>
            </div>
          )}
          {currentSpot && (
            <p className="pz-hint" style={{ margin: "8px 0 0", display: "flex", alignItems: "center", gap: 6 }}>
              This poster’s scans count for <b style={{ color: "var(--ink)" }}>{currentSpot.area}</b>.
              <button type="button" className="pz-btn pz-btn--ghost" style={{ padding: 0, color: "var(--red)" }} onClick={() => dropSpot(currentSpot.id)}><X size={13} /> remove spot</button>
            </p>
          )}
          <div className={`myqr-preview myqr-preview--${design}`}>
            <canvas ref={canvasRef} aria-label="Poster preview" />
          </div>
          {design === "tolet" && (
            <>
              <button type="button" className="pz-btn pz-btn--gold pz-btn--block" style={{ marginTop: 12, minHeight: 52, fontSize: 16 }} onClick={download} disabled={busy === "pdf"}>
                <Download size={19} /> {busy === "pdf" ? "Making your banner…" : `Download my To-Let Banner${currentSpot ? ` · ${currentSpot.area}` : ""}`}
              </button>
              <p className="pz-hint" style={{ textAlign: "center", margin: "10px 0 0" }}>
                {partner.alt_phone && <>Your banner shows {formatPhone(contact)}. </>}
                <button type="button" className="myqr-link" onClick={() => setNumberOpen(true)}>Want to change your mobile number?</button>
              </p>
            </>
          )}
          <div style={{ display: design === "tolet" ? "none" : "flex", gap: 10, marginTop: 10 }}>
            <button type="button" className="pz-btn" style={{ flex: 1 }} onClick={() => fileRef.current?.click()} disabled={busy === "photo"}>
              <Camera size={17} /> {busy === "photo" ? "Uploading…" : photoSrc ? "Change photo" : "Add your photo"}
            </button>
            {photoSrc && (
              <button type="button" className="pz-btn" onClick={removePhoto} disabled={busy === "photo"} aria-label="Remove photo"><Trash2 size={17} /></button>
            )}
            <input ref={fileRef} type="file" accept="image/*" hidden onChange={pickPhoto} />
          </div>
          {design !== "tolet" && (
            <button type="button" className="pz-btn pz-btn--gold pz-btn--block" style={{ marginTop: 10 }} onClick={download} disabled={busy === "pdf"}>
              <Download size={18} /> {busy === "pdf" ? "Making your PDF…" : `Download A4 PDF${currentSpot ? ` · ${currentSpot.area}` : ""}`}
            </button>
          )}
          <Link to={pp("/insights")} className="pz-btn pz-btn--ghost" style={{ width: "100%", marginTop: 6 }}><BarChart3 size={16} /> Scans by area in your leads dashboard</Link>
          <p className="pz-hint" style={{ textAlign: "center", margin: "8px 0 0" }}>Print it and paste it where tenants look — society gates, cafés, PG notice boards.</p>
        </div>

        <div className="pz-section">
          <h2>Your storefront</h2>
          <p className="pz-meta" style={{ margin: "0 0 10px" }}>
            The QR opens <b style={{ color: "var(--ink)" }}>{storefrontDisplay(sf.code)}</b> — your photo, rating and the {sf.homes} live flat{Number(sf.homes) === 1 ? "" : "s"} you’ve listed.
          </p>
          {Number(sf.homes) === 0 && (
            <p className="pz-row" style={{ background: "var(--warnbg)", color: "var(--warn)", borderRadius: 10, padding: 10, fontSize: 13.5, margin: "0 0 10px" }}>
              Nothing to show yet. <Link to={pp("/add/property")} style={{ fontWeight: 700, color: "inherit" }}>Add a property</Link>
            </p>
          )}
          <ShareOptions url={storefrontUrl(sf.code)} title={`${partner.name || "My"} homes on MovEazy`}
            message={`See the homes I have for rent on MovEazy — tap ♥ on the ones you like: ${storefrontUrl(sf.code)}`}
            post={`🏠 ${sf.homes} verified rental home${Number(sf.homes) === 1 ? "" : "s"} available${partner.operational_areas?.length ? ` in ${partner.operational_areas.slice(0, 3).join(", ")}` : ""}. Photos, rent and details here — tap ♥ on what you like and I'll call you.${partner.phone ? ` ${partner.name ? `— ${partner.name}, ` : ""}${partner.phone}` : ""}`} />
          <a className="pz-btn" style={{ width: "100%", marginTop: 10 }} href={storefrontUrl(sf.code)} target="_blank" rel="noreferrer"><ExternalLink size={16} /> Open my storefront</a>
        </div>

        <div className="pz-section" style={{ padding: 0 }}>
          <h2 style={{ padding: "14px 14px 0" }}>Who liked what</h2>
          {(sf.likes || []).length === 0 ? (
            <p className="pz-meta" style={{ padding: "0 14px 14px", margin: 0 }}>When a tenant hearts one of your flats, they show up here — WhatsApp or call them in one tap.</p>
          ) : (
            sf.likes.map((l, i) => (
              <div key={`${l.property_id}-${l.at}`} className="pz-row" style={{ padding: "12px 14px", borderTop: i ? "1px solid var(--line)" : "1px solid var(--line)", alignItems: "flex-start" }}>
                <Avatar name={l.name} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <strong style={{ display: "block", fontSize: 15 }}>{l.name}</strong>
                  <span style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 13, color: "#E11D48", fontWeight: 700 }}>
                    <Heart size={12} fill="#E11D48" color="#E11D48" style={{ flex: "none" }} /> {named(l)}{l.rent ? ` · ${inr(l.rent)}` : ""}
                  </span>
                  <span className="pz-hint">{ago(l.at)}</span>
                  {l.phone && (
                    <div className="pz-row" style={{ gap: 8, marginTop: 8 }}>
                      <a className="pz-btn pz-btn--sm pz-wa" href={waLink(l.phone, `Hi ${l.name.split(" ")[0]}, this is ${partner.name || "your broker"} from MovEazy — you liked the ${named(l)}. Shall I set up a visit?`)} target="_blank" rel="noreferrer"><WhatsAppIcon size={15} /> WhatsApp</a>
                      <a className="pz-btn pz-btn--sm" href={telLink(l.phone)}><Phone size={15} /> Call</a>
                    </div>
                  )}
                </div>
                <Link to={pp(`/property/${l.property_id}`)} className="pz-prop-img" style={{ width: 64, height: 50, borderRadius: 8, overflow: "hidden", flex: "none", aspectRatio: "auto" }}>
                  <SmartListingImage listing={l} />
                </Link>
              </div>
            ))
          )}
        </div>
        {downloadedAt && <HowItWorks />}
      </div>
      <style>{CSS}</style>
      {numberOpen && <ContactNumberSheet partner={partner} onClose={() => setNumberOpen(false)} onSaved={reloadMe} />}
    </>
  );
}

const CSS = `
.myqr-key { display: inline-block; width: 9px; height: 9px; border-radius: 3px; background: var(--g); margin: 0 3px 0 8px; vertical-align: 0; }
.myqr-key--v { background: var(--gl2); }
.myqr-bars { display: flex; gap: 8px; align-items: flex-end; height: 104px; }
.myqr-bar { flex: 1; height: 100%; display: flex; flex-direction: column; align-items: stretch; justify-content: flex-end; gap: 4px; }
.myqr-bar span { font-size: 11px; color: var(--dim); text-align: center; }
.myqr-col { background: var(--gl2); border-radius: 6px; min-height: 3px; display: flex; flex-direction: column; justify-content: flex-end; overflow: hidden; }
.myqr-scan { background: var(--g); }
.myqr-designs { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.myqr-design { display: flex; align-items: center; gap: 10px; text-align: left; padding: 10px; border-radius: 12px; border: 1.5px solid var(--line); background: #fff; font: inherit; color: var(--ink); cursor: pointer; }
.myqr-design.on { border-color: var(--g); background: var(--gl); }
.myqr-design b { display: block; font-size: 14px; }
.myqr-design small { display: block; font-size: 12px; color: var(--dim); }
.myqr-thumb { flex: none; display: grid; place-items: center; border-radius: 5px; }
.myqr-thumb--profile { width: 38px; height: 27px; background: #F7F5EE; border: 1px solid var(--line); color: var(--ink); }
.myqr-thumb--premium { width: 27px; height: 38px; background: #0A3A2A; color: #E4B659; }
.myqr-intro { background: var(--noir); color: #fff; border-radius: 16px; padding: 14px 16px; margin-bottom: 12px; }
.myqr-intro b { display: block; font-size: 16px; font-weight: 800; color: #F0CF7C; }
.myqr-intro span { display: block; font-size: 13.5px; line-height: 1.45; color: rgba(255,255,255,.82); margin-top: 3px; }
.myqr-steps { list-style: none; margin: 4px 0 0; padding: 0; display: grid; gap: 12px; }
.myqr-steps li { display: flex; gap: 12px; align-items: flex-start; }
.myqr-steps li > span:last-child { display: grid; gap: 2px; font-size: 13px; color: var(--dim); line-height: 1.45; }
.myqr-steps b { font-size: 14.5px; color: var(--ink); }
.myqr-step-n { flex: none; width: 34px; height: 34px; border-radius: 99px; background: var(--gl); color: var(--g); display: grid; place-items: center; }
.myqr-link { border: 0; background: none; padding: 0; font: inherit; font-size: 13px; font-weight: 700; color: var(--g); text-decoration: underline; cursor: pointer; }
.myqr-thumb--tolet { width: 38px; height: 27px; background: #fff; border: 2px solid #E3141B; color: #E3141B; }
.myqr-spot { margin-top: 10px; padding: 12px; border-radius: 12px; background: #FBFAF7; border: 1px solid var(--line); }
.myqr-preview { margin-top: 12px; display: flex; justify-content: center; background: #EEF0EE; border-radius: 12px; padding: 12px; }
.myqr-preview canvas { display: block; width: 100%; height: auto; border-radius: 4px; box-shadow: 0 8px 24px rgba(0,0,0,.18); background: #fff; }
.myqr-preview--premium canvas { width: min(100%, 300px); }
`;
