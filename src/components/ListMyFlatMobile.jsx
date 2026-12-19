/**
 * "List my flat" — the mobile (phone-width) posting flow.
 *
 * A six-step dark stepper that replaces the light three-step form on small
 * screens only; pages/ListMyFlat.jsx keeps rendering its original layout on
 * tablet and desktop. On publish this hands the created row back up via
 * onPublished(), so the existing success screen (matched leads, visit slots,
 * wallet reward, broker plan) stays the single implementation of what happens
 * after a listing goes live.
 *
 * This is a re-layout, not a re-scoping: every question is the one the desktop
 * form already asks, in the same vocabulary, writing the same inventory
 * columns. The six steps are just a phone-shaped regrouping of the desktop
 * form's three, so nothing new needs a migration and both layouts stay
 * interchangeable.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useDragReorder } from "../hooks/useDragReorder";
import ListingMapPicker from "./ListingMapPicker";
import PropertyVisitSlots from "./PropertyVisitSlots";
import { reverseGeocode, nearbyLandmarks } from "../lib/geocode";
import { createInventoryItem, generatePropertyId, mediaRejectionReason } from "../lib/inventory";
import PhotoReview from "./PhotoReview";
import useVideoSnapshots from "../hooks/useVideoSnapshots";
import { fileReviewItems, uploadReviewedFiles } from "../lib/photoReview";
import { autoDepositHint } from "../lib/deposit";
import { describeMedia, isListingMediaFile, isVideoFile } from "../lib/listingMedia";
import { useHistorySteps } from "../hooks/useBackClose";
import { autoTitle, bedroomsForFlatType, flatmatesForFlatType } from "../lib/listingDraft";
import MovEazyLogo from "./branding/MovEAZYLogo";
import { fetchAllUserRequirements } from "../lib/userRequirements";
import { matchListingToRequirements } from "../lib/inventoryMatch";
import {
  DEFAULT_POSTING_AMENITIES, FLAT_TYPES, FURNISHINGS, OCCUPANTS, OCCUPANT_OPTIONS, MUST_HAVES, LIFESTYLE,
} from "../data/preferenceOptions";
import { useAreas, withCurrent } from "../lib/areas";
import CitySelect from "./city/CitySelect";
import { siteCity } from "../lib/cities";

const MINT = "#5EEAD4";
const GOLD = "#E8A33D";
const TOTAL_STEPS = 7;

const POSTER_ROLES = [
  ["owner", "Owner", "I own this property"],
  ["tenant", "Tenant", "I live here / passing it on"],
  ["broker", "Broker / Agent", "I'm listing on behalf of an owner"],
];
const RULE_OPTIONS = [
  "No Smoking", "No Pets", "No Alcohol", "Vegetarians Only",
  "Working Professionals Only", "Fully Furnished",
];
/** The account already told us who they are at signup, so the listing form
 *  opens on that role instead of always guessing "owner". seller is folded
 *  into broker, which is the posting role it corresponds to. */
export function posterRoleFor(user) {
  const r = String(user?.role || "").toLowerCase();
  if (r === "tenant") return "tenant";
  if (r === "broker" || r === "seller") return "broker";
  return "owner";
}

const GENDER_PREFS = [["any", "Co-ed / Any"], ["female", "Girls Only"], ["male", "Boys Only"]];

const STEP_COPY = [
  ["Let's get started 👋", "First, who's putting this flat up?"],
  ["Where is it?", "Renters find your flat by exactly this pin."],
  ["About the home", "The basics every renter asks about."],
  ["Rent & availability", "Set your price — you can always change it later."],
  ["What's it like?", "The details that match you to the right renters."],
  ["Photos & description", "Photos do most of the selling for you. A video helps too."],
  ["When can people visit?", "Your flat goes live once this is set — renters can only book a tour during times you open up."],
];

/* ── shared bits ───────────────────────────────────────────────────────────── */

function Q({ children, sub, required }) {
  return (
    <>
      <div style={{ color: "#F1F6F4", fontSize: 17, fontWeight: 700, marginBottom: sub ? 6 : 12 }}>
        {children}{required && <span style={{ color: "#FCA5A5", marginLeft: 3 }}>*</span>}
      </div>
      {sub && <div style={{ color: "#8AA5A0", fontSize: 13, marginBottom: 13, lineHeight: 1.45 }}>{sub}</div>}
    </>
  );
}

function SubQ({ children }) {
  return <div style={{ color: "#F1F6F4", fontSize: 15, fontWeight: 700, marginBottom: 10 }}>{children}</div>;
}

function Chip({ label, on, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        border: `1px solid ${on ? MINT : "rgba(255,255,255,.13)"}`,
        background: on ? "rgba(94,234,212,.10)" : "transparent",
        color: on ? MINT : "#9FB5B0",
        fontSize: 13.5, fontWeight: 600, padding: "11px 16px", borderRadius: 12,
        cursor: "pointer", fontFamily: "inherit",
      }}
    >
      {label}
    </button>
  );
}

function ChipRow({ options, value, onPick }) {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 9 }}>
      {options.map((o) => <Chip key={o} label={o} on={value === o} onClick={() => onPick(o)} />)}
    </div>
  );
}

function ChipMulti({ options, selected, onToggle }) {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 9 }}>
      {options.map((o) => <Chip key={o} label={o} on={selected.includes(o)} onClick={() => onToggle(o)} />)}
    </div>
  );
}

/** Bordered input shell — the design's rounded field with optional prefix/suffix. */
function Field({ prefix, suffix, accent, children }) {
  return (
    <div style={{
      display: "flex", alignItems: "center", gap: 10,
      border: `1px solid ${accent ? "rgba(94,234,212,.35)" : "rgba(255,255,255,.13)"}`,
      borderRadius: 14, padding: "0 15px",
      background: accent ? "rgba(94,234,212,.05)" : "rgba(255,255,255,.03)",
    }}>
      {prefix}
      {children}
      {suffix}
    </div>
  );
}

const inputStyle = {
  flex: 1, minWidth: 0, background: "transparent", border: "none", outline: "none",
  color: "#F1F6F4", fontSize: 15, padding: "16px 0", fontFamily: "inherit",
};
const optionStyle = { background: "#0A1817" };

function Caret() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#7E9994" strokeWidth="1.8" style={{ flex: "none" }} aria-hidden>
      <path d="M6 9.5 12 15.5 18 9.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** A labelled <select> in the dark field shell. */
function SelectField({ label, value, onChange, children, disabled, placeholder }) {
  return (
    <div>
      {label && <SubQ>{label}</SubQ>}
      <Field>
        <select
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          style={{
            ...inputStyle, appearance: "none",
            cursor: disabled ? "not-allowed" : "pointer",
            color: disabled ? "#6F8681" : value === "" ? "#6F8681" : "#F1F6F4",
          }}
        >
          {placeholder !== undefined && <option value="" style={optionStyle}>{placeholder}</option>}
          {children}
        </select>
        <Caret />
      </Field>
    </div>
  );
}

/* ── page ──────────────────────────────────────────────────────────────────── */

export default function ListMyFlatMobile({ user, onPublished }) {
  // The CRM's list of areas (lib/areas.js): pick one, never type.
  // The flat's city first; the areas are that city's (lib/cities.js).
  const [city, setCity] = useState(() => siteCity());
  const { names: areaNames } = useAreas(city);
  const [step, setStep] = useState(1);
  const [saving, setSaving] = useState(false);
  const [uploadMsg, setUploadMsg] = useState("");
  const [err, setErr] = useState("");

  // Set once the property row is actually created (leaving step 6) — the
  // final visit-timing step operates on this REAL row (its own property_id,
  // which may differ from the locally generated one below if createInventoryItem
  // had to retry after an id collision), not the placeholder.
  const [createdRow, setCreatedRow] = useState(null);
  const [createdMatches, setCreatedMatches] = useState([]);
  const [slotCount, setSlotCount] = useState(0);

  // 1 — who's posting
  const [postedBy, setPostedBy] = useState(() => posterRoleFor(user));

  // 2 — where
  const [area, setArea] = useState("");
  const [marker, setMarker] = useState(null);
  const [fullAddress, setFullAddress] = useState("");
  const [landmark, setLandmark] = useState("");
  const [landmarkOptions, setLandmarkOptions] = useState([]);
  const [resolvingAddr, setResolvingAddr] = useState(false);

  // 3 — the home
  const [flatType, setFlatType] = useState("2 BHK");
  const [bedrooms, setBedrooms] = useState(2);
  const [bedroomsTouched, setBedroomsTouched] = useState(false);
  // One bathroom per bedroom until it's picked by hand.
  const [bathroomsPicked, setBathrooms] = useState(null);
  const bathrooms = bathroomsPicked ?? bedrooms;
  // "" rather than 0 — the ground floor is a real answer, so 0 cannot also
  // mean "didn't say".
  const [floorNumber, setFloorNumber] = useState("");
  const [totalFloors, setTotalFloors] = useState("");
  const [furnishing, setFurnishing] = useState("Semi Furnished");
  const [maxFlatmates, setMaxFlatmates] = useState(0);
  const [flatmatesTouched, setFlatmatesTouched] = useState(false);
  const [genderPref, setGenderPref] = useState("any");

  // 4 — money
  const [rent, setRent] = useState("");
  const [deposit, setDeposit] = useState("");
  /** Left blank means "not stated" — the listing then shows no maintenance. */
  const [maintenance, setMaintenance] = useState("");
  const [availableFrom, setAvailableFrom] = useState("");

  // 5 — features
  // Only the occupant types start on. The exclusions below them are a claim
  // the poster has to make deliberately.
  const [occupantsAllowed, setOccupantsAllowed] = useState([...OCCUPANTS]);
  // Ticked for the poster; theirs to remove. See DEFAULT_POSTING_AMENITIES.
  const [amenities, setAmenities] = useState([...DEFAULT_POSTING_AMENITIES]);
  const [lifestyle, setLifestyle] = useState([]);
  const [houseRules, setHouseRules] = useState([]);

  // 6 — describe
  const [title, setTitle] = useState("");
  /** Set once the poster types their own title — after that we never touch it. */
  const [titleTouched, setTitleTouched] = useState(false);
  const [description, setDescription] = useState("");
  const [photoFiles, setPhotoFiles] = useState([]);
  const [photoPreviews, setPhotoPreviews] = useState([]);

  const propertyId = useMemo(() => generatePropertyId(), []);

  /**
   * Keep the suggested title tracking what's been picked, until the poster
   * writes their own. The old `t || …` guard wrote it once — the moment an
   * address resolved, while the flat type was still the default — and then
   * froze, so choosing 3 BHK afterwards left the listing titled "2 BHK".
   */
  useEffect(() => {
    if (titleTouched) return;
    setTitle(autoTitle(flatType, area));
  }, [area, flatType, titleTouched]);

  /** Same rule for bedrooms: follow the flat type until it's set by hand. */
  useEffect(() => {
    if (bedroomsTouched) return;
    const implied = bedroomsForFlatType(flatType);
    if (implied != null) setBedrooms(implied);
  }, [flatType, bedroomsTouched]);

  /** And for flatmates — an entire flat has none. */
  useEffect(() => {
    if (flatmatesTouched) return;
    setMaxFlatmates(flatmatesForFlatType(flatType));
  }, [flatType, flatmatesTouched]);

  const previewsRef = useRef(photoPreviews);
  previewsRef.current = photoPreviews;
  useEffect(() => () => previewsRef.current.forEach((u) => URL.revokeObjectURL(u)), []);

  const toggleIn = (setter) => (v) =>
    setter((prev) => (prev.includes(v) ? prev.filter((x) => x !== v) : [...prev, v]));

  // The map is the only source of the flat's exact address: whenever the pin
  // moves, reverse-geocode it and pull nearby named places to offer as landmarks.
  const handleMarkerChange = async (pos) => {
    setMarker(pos);
    setErr("");
    if (!pos) { setFullAddress(""); setLandmarkOptions([]); setLandmark(""); return; }
    setResolvingAddr(true);
    try {
      const [r, near] = await Promise.all([
        reverseGeocode(pos[0], pos[1]),
        nearbyLandmarks(pos[0], pos[1], { limit: 12 }),
      ]);
      setFullAddress(r?.display || "");
      const opts = (near || []).map((n) => n.display);
      setLandmarkOptions(opts);
      setLandmark(opts[0] || "");
    } catch {
      setFullAddress(""); setLandmarkOptions([]); setLandmark("");
    } finally {
      setResolvingAddr(false);
    }
  };

  const addPhotos = (fileList) => {
    const picked = Array.from(fileList || []).filter(isListingMediaFile);
    const tooBig = picked.map(mediaRejectionReason).filter(Boolean);
    if (tooBig.length) setErr(tooBig[0]);
    const files = picked.filter((f) => !mediaRejectionReason(f));
    if (!files.length) return;
    setPhotoFiles((p) => [...p, ...files]);
    setPhotoPreviews((p) => [...p, ...files.map((f) => URL.createObjectURL(f))]);
  };
  const removePhoto = (i) => {
    setPhotoPreviews((p) => { URL.revokeObjectURL(p[i]); return p.filter((_, x) => x !== i); });
    setPhotoFiles((p) => p.filter((_, x) => x !== i));
  };
  // Drag to reorder: the files and their previews move together, keyed by the preview.
  const movePhoto = (fromKey, toKey) => {
    const from = photoPreviews.indexOf(fromKey);
    const to = photoPreviews.indexOf(toKey);
    if (from < 0 || to < 0 || from === to) return;
    const move = (list) => { const next = [...list]; const [x] = next.splice(from, 1); next.splice(to, 0, x); return next; };
    setPhotoPreviews(move);
    setPhotoFiles(move);
  };
  const sortPhotos = useDragReorder(movePhoto);
  // A video with no photos gets stills of its own.
  const snapItems = useMemo(() => fileReviewItems(photoFiles, photoPreviews), [photoFiles, photoPreviews]);
  const pickingStills = useVideoSnapshots({
    items: snapItems,
    onAdd: (files) => {
      setPhotoFiles((p) => [...files, ...p]);
      setPhotoPreviews((p) => [...files.map((f) => URL.createObjectURL(f)), ...p]);
    },
    onDrop: (keys) => {
      const gone = (_, i) => !keys.includes(photoPreviews[i]);
      setPhotoFiles((p) => p.filter(gone));
      setPhotoPreviews((p) => p.filter(gone));
      keys.forEach((k) => URL.revokeObjectURL(k));
    },
  });


  // Same rules the desktop form enforces, split across the seven steps —
  // plus step 7's own rule: at least one real, saved visit time slot (tracked
  // via PropertyVisitSlots' onSlotsChanged below), not just a filled-in form.
  const validate = () => {
    if (step === 2) {
      if (!area) return "Select the flat's area.";
      if (!marker) return "Drop a pin on the map to set the exact address.";
    }
    if (step === 4 && !rent) return "Enter the monthly rent.";
    // Photo or video, either will do — a video-only listing shows its
    // walkthrough on the card rather than an empty box.
    if (step === 6 && photoFiles.length === 0) {
      return "Add at least one photo or a video of your flat.";
    }
    if (step === TOTAL_STEPS && slotCount < 1) return "Add at least one visit time slot — renters need a time to book before your flat can go live.";
    return "";
  };

  // Creates the real inventory row. Runs once, on leaving step 6 — the visit-
  // timing step needs an actual property_id to write property_visit_slots
  // against (that table's FK requires the property to already exist), so the
  // listing is genuinely published here, then step 7 finishes it off.
  // The review screen (swipe, reorder, frame the cover) opens before publishing
  // whenever there are photos; `rev` is what it settled.
  const [reviewing, setReviewing] = useState(false);
  const publishListing = async (rev) => {
    if (pickingStills) { setErr("Picking photos from your video — a few seconds, then try again."); return; }
    if (!rev && photoFiles.some((f) => !isVideoFile(f))) { setReviewing(true); return; }
    setSaving(true);
    setErr("");
    try {
      let images = [];
      let coverImageUrl = "";
      if (photoFiles.length) {
        const label = describeMedia(photoFiles.map((f) => (isVideoFile(f) ? "x.mp4" : "x.jpg")));
        setUploadMsg(`Uploading ${label}…`);
        const skipped = [];
        ({ images, coverImageUrl } = await uploadReviewedFiles({
          files: photoFiles, previews: photoPreviews, rev, folder: propertyId,
          onProgress: (d, t) => setUploadMsg(`Uploading ${label}… ${d}/${t}`),
          onFileError: (file, why) => skipped.push(`${file.name || "A file"}: ${why}`),
        }));
        if (skipped.length) setErr(`Couldn't upload ${skipped.length} file${skipped.length === 1 ? "" : "s"} — ${skipped[0]}`);
      }
      setUploadMsg("");
      const row = await createInventoryItem({
        propertyId, postedBy, phone: user?.phone || "", city, area, nearbyAreas: [], fullAddress, landmark,
        latitude: marker?.[0] ?? null, longitude: marker?.[1] ?? null,
        rent, deposit, maintenance, availableFrom, flatType, bedrooms, bathrooms, floorNumber, totalFloors, furnishing,
        maxFlatmates, genderPref, occupantsAllowed, amenities, lifestyle, houseRules,
        title, description, images, coverImageUrl,
      }, user);
      let matches = [];
      try {
        matches = matchListingToRequirements(row, await fetchAllUserRequirements(), { min: 40 }).slice(0, 8);
      } catch { /* matching is best-effort; never block a successful publish */ }
      setCreatedRow(row);
      setCreatedMatches(matches);
      setSaving(false);
      setStep(TOTAL_STEPS);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (e) {
      console.error(e);
      setErr(e?.message || "Something went wrong while publishing.");
      setSaving(false);
      setUploadMsg("");
    }
  };

  const onNext = () => {
    const v = validate();
    if (v) { setErr(v); return; }
    setErr("");
    if (step === 6) {
      // Already created (e.g. came back to review step 6) — don't publish twice.
      if (createdRow) { setStep(TOTAL_STEPS); window.scrollTo({ top: 0, behavior: "smooth" }); return; }
      publishListing();
      return;
    }
    if (step === TOTAL_STEPS) { onPublished?.(createdRow, createdMatches); return; }
    setStep((s) => s + 1);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const onBack = () => {
    setErr("");
    setStep((s) => Math.max(1, s - 1));
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // Swiping right mid-flow used to throw away a half-filled listing and leave
  // the page. It walks back one question at a time, like the Back button right
  // there on screen. Steps here are 1-based, so depth is one less.
  useHistorySteps(step - 1, onBack);

  const [stepTitle, stepSub] = STEP_COPY[step - 1];

  return (
    <div style={{ background: "radial-gradient(90% 60% at 50% 0%,#0d2320,#07100F 70%)", minHeight: "100dvh", fontFamily: "'Manrope',system-ui,sans-serif" }}>
      {/* HERO */}
      <div style={{ position: "relative", padding: "18px 22px 26px", overflow: "hidden" }}>
        <div aria-hidden style={{ position: "absolute", inset: "-40px -20px auto", height: 340, background: "radial-gradient(70% 80% at 20% 30%,rgba(94,234,212,.12),transparent 70%)", pointerEvents: "none" }} />
        <div style={{ position: "relative", zIndex: 2 }}>
          <MovEazyLogo variant="dark" size="md" />

          {/* Reward banner — a stat badge, not a sentence: the number does the talking. */}
          <div style={{
            display: "flex", alignItems: "center", gap: 14, marginTop: 18,
            border: "1px solid rgba(232,163,61,.4)",
            background: "linear-gradient(135deg, rgba(232,163,61,.16), rgba(232,163,61,.04))",
            borderRadius: 16, padding: "13px 16px",
            boxShadow: "0 8px 24px rgba(232,163,61,.08)",
          }}>
            <span aria-hidden style={{
              flex: "none", width: 46, height: 46, borderRadius: "50%",
              background: "rgba(232,163,61,.18)", border: "1px solid rgba(232,163,61,.35)",
              display: "flex", alignItems: "center", justifyContent: "center",
            }}>
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke={GOLD} strokeWidth="1.7">
                <rect x="2.5" y="7.5" width="19" height="13" rx="2.5" />
                <path d="M2.5 11.5h19M12 7.5v13" strokeLinecap="round" />
                <path d="M12 7.5S9.8 3.5 7.6 4.4C5.9 5.1 6.6 7.5 9 7.5zM12 7.5s2.2-4 4.4-3.1c1.7.7 1 3.1-1.4 3.1z" strokeLinejoin="round" />
              </svg>
            </span>
            <div style={{ minWidth: 0 }}>
              <div style={{ display: "flex", alignItems: "baseline", gap: 7 }}>
                <span style={{ color: GOLD, fontSize: 25, fontWeight: 900, letterSpacing: "-.02em", lineHeight: 1 }}>₹7,000</span>
                <span style={{ color: "#F1F6F4", fontSize: 13.5, fontWeight: 800 }}>Cash Reward</span>
              </div>
              <div style={{ color: "#C9AE85", fontSize: 12.5, fontWeight: 600, marginTop: 3 }}>for every room you list</div>
            </div>
          </div>

          <div style={{ fontFamily: "'Caveat',cursive", fontWeight: 700, fontSize: 38, lineHeight: 1.05, color: "#fff", marginTop: 20 }}>
            List your flat.
          </div>
          <div style={{ fontFamily: "'Caveat',cursive", fontWeight: 700, fontSize: 31, lineHeight: 1.15, marginTop: 2 }}>
            <span style={{ color: MINT }}>Fast, free &amp; </span>
            <span style={{ color: GOLD, borderBottom: `3px solid rgba(232,163,61,.85)`, paddingBottom: 2 }}>effortless.</span>
          </div>
          <p style={{ color: "#A9C0BB", fontSize: 14.5, lineHeight: 1.45, marginTop: 14 }}>
            Reach thousands of verified tenants and rent on your terms.
          </p>
        </div>
      </div>

      {/* FORM SHEET */}
      <div style={{ background: "#0A1817", border: "1px solid rgba(255,255,255,.08)", borderRadius: "26px 26px 0 0", padding: "26px 20px 30px" }}>
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 16 }}>
          <div style={{ flex: 1 }}>
            <div style={{ color: "#F1F6F4", fontWeight: 800, fontSize: 22, letterSpacing: "-.02em" }}>{stepTitle}</div>
            <div style={{ color: "#8AA5A0", fontSize: 14, marginTop: 7, lineHeight: 1.45 }}>{stepSub}</div>
          </div>
          <div style={{ flex: "none", width: 52, height: 52, borderRadius: "50%", border: "1px solid rgba(255,255,255,.12)", background: "rgba(255,255,255,.04)", display: "flex", alignItems: "center", justifyContent: "center", color: "#F1F6F4", fontSize: 14, fontWeight: 700 }}>
            {step}/{TOTAL_STEPS}
          </div>
        </div>

        <div style={{ height: 5, borderRadius: 5, background: "rgba(255,255,255,.09)", marginTop: 20, overflow: "hidden" }}>
          <div style={{ height: "100%", width: `${(step / TOTAL_STEPS) * 100}%`, borderRadius: 5, background: "linear-gradient(90deg,#5EEAD4,#3FCFB8)", transition: "width .45s cubic-bezier(.16,1,.3,1)" }} />
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 26, marginTop: 30 }}>
          {step === 1 && (
            <>
              <div>
                <Q>Who&apos;s posting this flat?</Q>
                <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
                  {POSTER_ROLES.map(([v, label, sub]) => {
                    const on = postedBy === v;
                    return (
                      <button key={v} type="button" onClick={() => setPostedBy(v)}
                        style={{
                          textAlign: "left", padding: "14px 16px", borderRadius: 13, cursor: "pointer", fontFamily: "inherit",
                          border: `1px solid ${on ? MINT : "rgba(255,255,255,.13)"}`,
                          background: on ? "rgba(94,234,212,.10)" : "rgba(255,255,255,.02)",
                        }}>
                        <span style={{ display: "block", color: on ? MINT : "#F1F6F4", fontSize: 14.5, fontWeight: 700 }}>{label}</span>
                        <span style={{ display: "block", color: "#8AA5A0", fontSize: 12.5, marginTop: 3 }}>{sub}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {step === 2 && (
            <>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
                <div>
                  <SubQ>City</SubQ>
                  <Field>
                    <CitySelect value={city} onChange={(c) => { setCity(c); setArea(""); }} style={inputStyle} />
                  </Field>
                </div>
                <SelectField label="Area *" value={area} onChange={setArea} placeholder="Select…">
                  {withCurrent(areaNames, area).map((a) => <option key={a} value={a} style={optionStyle}>{a}</option>)}
                </SelectField>
              </div>

              <div>
                <Q required sub="Search an address or tap the map to drop the pin. This is the flat's exact location — renters see it here on the map.">
                  Exact address of the flat
                </Q>
                <ListingMapPicker
                  theme="dark"
                  city={city}
                  markerPosition={marker}
                  onMarkerChange={handleMarkerChange}
                  height={230}
                  focusQuery={area && area !== "Other" ? `${area}, ${city}` : ""}
                />
                {marker && (
                  <div style={{ marginTop: 12, padding: 13, borderRadius: 13, border: "1px solid rgba(255,255,255,.1)", background: "rgba(255,255,255,.02)" }}>
                    <p style={{ color: "#6F8681", fontSize: 10.5, fontWeight: 700, textTransform: "uppercase", letterSpacing: ".04em", marginBottom: 4 }}>Pinned address</p>
                    <p style={{ color: "#E5F1EE", fontSize: 13, fontWeight: 600, lineHeight: 1.4 }}>
                      {resolvingAddr ? "Looking up address…" : (fullAddress || "Address unavailable — the pin location is saved.")}
                    </p>
                    <p style={{ color: "#6F8681", fontSize: 11, marginTop: 5 }}>{marker[0].toFixed(5)}, {marker[1].toFixed(5)}</p>
                  </div>
                )}
              </div>

              <div>
                <SelectField
                  label="Nearby landmark"
                  value={landmark}
                  onChange={setLandmark}
                  disabled={landmarkOptions.length === 0}
                  placeholder={resolvingAddr ? "Finding the best landmark nearby…" : landmarkOptions.length === 0 ? "Drop a pin on the map above first…" : "Select a nearby landmark…"}
                >
                  {landmarkOptions.map((o) => <option key={o} value={o} style={optionStyle}>{o}</option>)}
                </SelectField>
                {landmark && landmarkOptions.length > 0 && (
                  <p style={{ color: "#6F8681", fontSize: 11.5, marginTop: 8, lineHeight: 1.45 }}>
                    Auto-picked the most prominent spot within 1&nbsp;km — change it if you&apos;d prefer another.
                  </p>
                )}
              </div>
            </>
          )}

          {step === 3 && (
            <>
              <div>
                <Q>Home type</Q>
                <ChipRow options={FLAT_TYPES} value={flatType} onPick={setFlatType} />
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
                <SelectField label="Bedrooms" value={String(bedrooms)} onChange={(v) => { setBedroomsTouched(true); setBedrooms(Number(v)); }}>
                  {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n} style={optionStyle}>{n}</option>)}
                </SelectField>
                <SelectField label="Bathrooms" value={String(bathrooms)} onChange={(v) => setBathrooms(Number(v))}>
                  {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n} style={optionStyle}>{n}</option>)}
                </SelectField>
                <SelectField label="Floor" value={floorNumber} onChange={setFloorNumber} placeholder="Not sure">
                  <option value="0" style={optionStyle}>Ground</option>
                  {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20].slice(1).map((n) => <option key={n} value={n} style={optionStyle}>{n}</option>)}
                </SelectField>
                <SelectField label="Floors in building" value={totalFloors} onChange={setTotalFloors} placeholder="Not sure">
                  {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20].slice(1).map((n) => <option key={n} value={n} style={optionStyle}>{n}</option>)}
                </SelectField>
              </div>
              <div>
                <Q>Furnishing</Q>
                <ChipRow options={FURNISHINGS} value={furnishing} onPick={setFurnishing} />
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
                <SelectField label="Max flatmates" value={String(maxFlatmates)} onChange={(v) => { setFlatmatesTouched(true); setMaxFlatmates(Number(v)); }}>
                  {[0, 1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n} style={optionStyle}>{n}</option>)}
                </SelectField>
                <SelectField label="Preferred gender" value={genderPref} onChange={setGenderPref}>
                  {GENDER_PREFS.map(([v, l]) => <option key={v} value={v} style={optionStyle}>{l}</option>)}
                </SelectField>
              </div>
            </>
          )}

          {step === 4 && (
            <>
              <div>
                <Q required>Monthly rent</Q>
                <Field
                  accent
                  prefix={<span style={{ color: MINT, fontSize: 20, fontWeight: 800, flex: "none" }}>₹</span>}
                  suffix={<span style={{ color: "#6F8681", fontSize: 13, fontWeight: 600, flex: "none" }}>/ month</span>}
                >
                  <input type="number" min="0" placeholder="" value={rent}
                    onChange={(e) => setRent(e.target.value)} style={{ ...inputStyle, fontSize: 19, fontWeight: 700 }} />
                </Field>
              </div>
              <div>
                <Q>Security deposit</Q>
                <Field prefix={<span style={{ color: "#6F8681", fontSize: 16, fontWeight: 700, flex: "none" }}>₹</span>}>
                  <input type="number" min="0" placeholder={autoDepositHint(rent)} value={deposit}
                    onChange={(e) => setDeposit(e.target.value)} style={inputStyle} />
                </Field>
              </div>
              <div>
                <Q sub="Leave blank if there isn't one — we never invent a figure.">Monthly maintenance</Q>
                <Field prefix={<span style={{ color: "#6F8681", fontSize: 16, fontWeight: 700, flex: "none" }}>₹</span>}>
                  <input type="number" min="0" placeholder="Optional" value={maintenance}
                    onChange={(e) => setMaintenance(e.target.value)} style={inputStyle} />
                </Field>
              </div>
              <div>
                <Q>Available from</Q>
                <Field>
                  <input type="date" value={availableFrom} onChange={(e) => setAvailableFrom(e.target.value)} style={inputStyle} />
                </Field>
              </div>
            </>
          )}

          {step === 5 && (
            <>
              <div>
                <Q>Who can live here?</Q>
                <ChipMulti options={OCCUPANT_OPTIONS} selected={occupantsAllowed} onToggle={toggleIn(setOccupantsAllowed)} />
              </div>
              <div>
                <Q>Amenities</Q>
                <ChipMulti options={MUST_HAVES} selected={amenities} onToggle={toggleIn(setAmenities)} />
              </div>
              <div>
                <Q>Lifestyle nearby</Q>
                <ChipMulti options={LIFESTYLE} selected={lifestyle} onToggle={toggleIn(setLifestyle)} />
              </div>
              <div>
                <Q>House rules / tags</Q>
                <ChipMulti options={RULE_OPTIONS} selected={houseRules} onToggle={toggleIn(setHouseRules)} />
              </div>
            </>
          )}

          {step === 6 && (
            <>
              <div>
                <Q>Listing title</Q>
                <Field>
                  <input type="text" placeholder="e.g. Bright 2 BHK in HSR" value={title}
                    onChange={(e) => { setTitleTouched(true); setTitle(e.target.value); }} style={inputStyle} />
                </Field>
              </div>
              <div>
                <Q>Description</Q>
                <textarea rows={4} value={description} onChange={(e) => setDescription(e.target.value)}
                  placeholder="Describe the flat, the vibe, and what makes it special…"
                  style={{
                    width: "100%", background: "rgba(255,255,255,.03)", border: "1px solid rgba(255,255,255,.13)",
                    borderRadius: 14, padding: 15, color: "#F1F6F4", fontSize: 14.5, lineHeight: 1.5,
                    outline: "none", resize: "none", fontFamily: "inherit",
                  }} />
              </div>
              <div>
                <Q required sub="Add a few clear photos — select many at once from your gallery. A walkthrough video is welcome too; renters see it after the fourth photo.">
                  Photos &amp; video {photoPreviews.length > 0 && (
                    <span style={{ color: "#6F8681", fontWeight: 600 }}>
                      · {describeMedia(photoFiles.map((f) => (isVideoFile(f) ? "x.mp4" : "x.jpg")))}
                    </span>
                  )}
                </Q>
                {pickingStills && <p role="status" style={{ color: "#6F8681", fontSize: 12.5, margin: "0 0 10px" }}>Picking photos from your video…</p>}
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 11 }}>
                  {photoPreviews.map((src, i) => {
                    const video = isVideoFile(photoFiles[i]);
                    // Mirrors coverMedia: the first photo takes the cover, and
                    // only a listing with no photos lets a video have it.
                    const firstPhoto = photoFiles.findIndex((f) => !isVideoFile(f));
                    const isCover = i === (firstPhoto === -1 ? 0 : firstPhoto);
                    const badge = video && !isCover ? "VIDEO" : isCover ? "COVER" : "";
                    return (
                      <div key={src} {...sortPhotos.bind(src)} style={{ position: "relative", aspectRatio: "4/3", borderRadius: 14, overflow: "hidden", border: "1px solid rgba(255,255,255,.13)", ...sortPhotos.dragStyle(src) }}>
                        {video ? (
                          <video src={src} style={{ width: "100%", height: "100%", objectFit: "cover", pointerEvents: "none" }} muted playsInline preload="metadata" />
                        ) : (
                          <img src={src} alt={`Photo ${i + 1}`} draggable={false} style={{ width: "100%", height: "100%", objectFit: "cover", pointerEvents: "none" }} />
                        )}
                        <button type="button" onClick={() => removePhoto(i)} aria-label={`Remove ${video ? "video" : "photo"} ${i + 1}`}
                          style={{ position: "absolute", top: 6, right: 6, width: 26, height: 26, borderRadius: "50%", border: "none", background: "rgba(4,17,15,.75)", color: "#fff", fontSize: 15, lineHeight: 1, cursor: "pointer" }}>
                          ×
                        </button>
                        {badge && (
                          <span style={{ position: "absolute", bottom: 6, left: 6, padding: "2px 7px", borderRadius: 5, background: "rgba(4,17,15,.75)", color: "#fff", fontSize: 9, fontWeight: 800, letterSpacing: ".04em" }}>{badge}</span>
                        )}
                      </div>
                    );
                  })}
                  <label style={{
                    aspectRatio: "4/3", borderRadius: 14, cursor: "pointer",
                    border: "1px dashed rgba(94,234,212,.4)", background: "rgba(94,234,212,.05)",
                    display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 8, textAlign: "center", padding: 10,
                  }}>
                    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke={MINT} strokeWidth="1.6" aria-hidden>
                      <path d="M12 6v12M6 12h12" strokeLinecap="round" />
                    </svg>
                    <span style={{ color: MINT, fontSize: 12.5, fontWeight: 700 }}>
                      {photoPreviews.length ? "Add more" : "Tap to upload"}
                    </span>
                    <input type="file" accept="image/*,video/*" multiple hidden onChange={(e) => { addPhotos(e.target.files); e.target.value = ""; }} />
                  </label>
                </div>
                {photoPreviews.length > 1 && (
                  <p style={{ color: "#6F8681", fontSize: 12, margin: "10px 0 0" }}>Drag a photo to change the order — the first one is the cover.</p>
                )}
              </div>

              {/* Listing summary — the desktop form's final recap. */}
              <div style={{ borderRadius: 14, border: "1px solid rgba(255,255,255,.1)", background: "rgba(255,255,255,.02)", padding: 15 }}>
                <p style={{ color: "#F1F6F4", fontSize: 14, fontWeight: 800, marginBottom: 10 }}>Listing summary</p>
                {[
                  ["Property ID", propertyId],
                  ["Posted by", postedBy[0].toUpperCase() + postedBy.slice(1)],
                  ["Area", area || "—"],
                  ["Home", `${flatType} · ${furnishing}`],
                  ["Rent", rent ? `₹${Number(rent).toLocaleString("en-IN")}/mo` : "—"],
                ].map(([k, v]) => (
                  <div key={k} style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: "5px 0" }}>
                    <span style={{ color: "#8AA5A0", fontSize: 12.5 }}>{k}</span>
                    <span style={{ color: "#E5F1EE", fontSize: 12.5, fontWeight: 700, textAlign: "right", minWidth: 0 }}>{v}</span>
                  </div>
                ))}
              </div>
            </>
          )}

          {step === 7 && (
            <>
              <Q required sub="This is what makes your flat bookable — renters can only schedule a tour inside the times you open up here. Set at least one before you can publish.">
                Set your visit timings
              </Q>
              {createdRow ? (
                <PropertyVisitSlots
                  propertyId={createdRow.property_id}
                  hideMarkSold
                  onSlotsChanged={setSlotCount}
                />
              ) : (
                <p style={{ color: "#8AA5A0", fontSize: 13 }}>Preparing your listing…</p>
              )}
            </>
          )}
        </div>

        {(err || uploadMsg) && (
          <p style={{ color: err ? "#FCA5A5" : "#8AA5A0", fontSize: 13, fontWeight: 600, marginTop: 18, lineHeight: 1.45 }}>
            {err || uploadMsg}
          </p>
        )}
      </div>

      {/* STICKY FOOTER */}
      <div style={{
        position: "sticky", bottom: 0, zIndex: 5,
        padding: "14px 20px calc(18px + env(safe-area-inset-bottom,0px))",
        background: "linear-gradient(180deg,rgba(10,24,23,0),#0A1817 32%)",
        borderTop: "1px solid rgba(255,255,255,.06)",
      }}>
        <div style={{ display: "flex", gap: 11, alignItems: "center" }}>
          {step > 1 && (
            <button type="button" onClick={onBack} aria-label="Back" disabled={saving}
              style={{ flex: "none", width: 54, height: 54, borderRadius: 100, border: "1px solid rgba(255,255,255,.16)", background: "rgba(255,255,255,.04)", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#F1F6F4" strokeWidth="1.9" aria-hidden>
                <path d="M14.5 5.5 8 12l6.5 6.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          )}
          {reviewing && (
            <PhotoReview
              items={fileReviewItems(photoFiles, photoPreviews)}
              confirmLabel="Publish"
              busy={saving}
              onCancel={() => setReviewing(false)}
              onConfirm={async (rev) => { setReviewing(false); await publishListing(rev); }}
            />
          )}
          <button type="button" onClick={onNext} disabled={saving}
            style={{
              flex: 1, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12,
              background: MINT, color: "#04211D", fontWeight: 800, fontSize: 16.5,
              padding: "8px 8px 8px 24px", borderRadius: 100, border: "none",
              cursor: saving ? "default" : "pointer", opacity: saving ? 0.7 : 1, fontFamily: "inherit",
            }}>
            {saving ? "Publishing…" : step === TOTAL_STEPS ? "Publish my flat" : "Continue"}
            <span style={{ flex: "none", width: 38, height: 38, borderRadius: "50%", background: "rgba(4,33,29,.14)", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="#04211D" strokeWidth="2" aria-hidden>
                <path d="M4.5 12h14M13 6.5 18.5 12 13 17.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
          </button>
        </div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 9, marginTop: 14 }}>
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#6F8681" strokeWidth="2" aria-hidden>
            <rect x="4.5" y="10.5" width="15" height="10" rx="2.5" />
            <path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" strokeLinecap="round" />
          </svg>
          <span style={{ color: "#8AA5A0", fontSize: 12.5, fontWeight: 600 }}>
            <span style={{ color: GOLD, fontWeight: 800 }}>₹7,000 Cash Reward</span> for every room you list
          </span>
        </div>
      </div>
    </div>
  );
}
