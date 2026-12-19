import { useState, useEffect, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { useDragReorder } from "../hooks/useDragReorder";
import { useAuth } from "../context/AuthContext";
import { useHistorySteps } from "../hooks/useBackClose";
import { autoTitle, bedroomsForFlatType, flatmatesForFlatType } from "../lib/listingDraft";
import Navbar from "../components/layout/Navbar";
import Footer from "../components/layout/Footer";
import PageShell from "../components/layout/PageShell";
import ListingMapPicker from "../components/ListingMapPicker";
import ListMyFlatMobile, { posterRoleFor } from "../components/ListMyFlatMobile";
import { reverseGeocode, nearbyLandmarks } from "../lib/geocode";
import { createInventoryItem, generatePropertyId, mediaRejectionReason } from "../lib/inventory";
import PhotoReview from "../components/PhotoReview";
import useVideoSnapshots from "../hooks/useVideoSnapshots";
import { fileReviewItems, uploadReviewedFiles } from "../lib/photoReview";
import { autoDepositHint } from "../lib/deposit";
import {
  coverMedia, describeMedia, isListingMediaFile, isVideoFile, isVideoUrl,
} from "../lib/listingMedia";
import { fetchAllUserRequirements } from "../lib/userRequirements";
import { matchListingToRequirements } from "../lib/inventoryMatch";
import { fetchSlotsForProperty, addVisitSlot, deleteVisitSlot } from "../lib/visits";
import { fetchMyListingStats, fetchPropertyVisits } from "../lib/ownerDashboard";
import {
  DEFAULT_POSTING_AMENITIES, FLAT_TYPES, FURNISHINGS, OCCUPANTS, OCCUPANT_OPTIONS,
  MUST_HAVES, LIFESTYLE,
} from "../data/preferenceOptions";
import { useAreas, withCurrent } from "../lib/areas";
import CitySelect from "../components/city/CitySelect";
import { siteCity } from "../lib/cities";

const BRAND_RED = "#ff3131";
const RULE_OPTIONS = [
  "No Smoking", "No Pets", "No Alcohol", "Vegetarians Only",
  "Working Professionals Only", "Fully Furnished",
];
const POSTER_ROLES = [
  ["owner", "Owner", "I own this property"],
  ["tenant", "Tenant", "I live here / passing it on"],
  ["broker", "Broker / Agent", "I'm listing on behalf of an owner"],
];

/** Compact / affordable homes earn a ₹7,000 wallet reward, credited on a successful sale. */
const WALLET_REWARD_TYPES = ["1 RK", "1 BHK", "Room in Preoccupied flat"];
const WALLET_REWARD_AMOUNT = 7000;
const fmtWallet = (n) => `₹${Number(n || 0).toLocaleString("en-IN")}`;

const inp = "w-full px-4 py-3 rounded-xl border border-gray-200 bg-white text-[14px] text-gray-900 placeholder:text-gray-400 outline-none transition-all focus:border-red-400 focus:ring-2 focus:ring-red-100";

/** Phone-width only: the posting form gets its own mobile layout (components/ListMyFlatMobile.jsx).
 *  Tablet and desktop keep the three-step form below. Tracked live so a rotation
 *  or resize swaps layouts instead of stranding a half-filled form. */
function useIsPhone() {
  const query = "(max-width: 767px)";
  const [isPhone, setIsPhone] = useState(
    () => typeof window !== "undefined" && window.matchMedia(query).matches
  );
  useEffect(() => {
    const mq = window.matchMedia(query);
    const onChange = (e) => setIsPhone(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  return isPhone;
}

function Label({ children, required }) {
  return (
    <label className="block text-[11px] font-bold text-gray-500 uppercase tracking-wide mb-2">
      {children}{required && <span className="text-red-500 ml-0.5">*</span>}
    </label>
  );
}

function Chip({ label, active, onClick }) {
  return (
    <button type="button" onClick={onClick}
      className="px-3.5 py-1.5 rounded-full text-[12px] font-bold border transition-all"
      style={{ borderColor: active ? BRAND_RED : "#e2e8f0", background: active ? "#fff5f5" : "white", color: active ? BRAND_RED : "#64748b" }}>
      {label}
    </button>
  );
}

function Card({ children, className = "" }) {
  return (
    <div className={`bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden mb-4 ${className}`}>
      {children}
    </div>
  );
}

/** A multi-select chip group backed by a string[] in state. */
function ChipMulti({ options, selected, onToggle }) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((o) => (
        <Chip key={o} label={o} active={selected.includes(o)} onClick={() => onToggle(o)} />
      ))}
    </div>
  );
}

/** Matched seekers stay anonymous to the poster: contact details belong to the
 *  seeker, and MovEazy brokers the introduction. A stable per-seeker handle
 *  keeps the list readable without leaking an email or a real name. */
function seekerHandle(requirement, i) {
  const id = String(requirement?.user_id || "");
  return `Seeker #${id ? id.replace(/-/g, "").slice(0, 6).toUpperCase() : String(i + 1).padStart(3, "0")}`;
}

/** Emerald tokens for the post-success screen, matching the owner flow design. */
const SUCCESS = {
  ink: "#134E42",
  teal: "#159C74",
  mintSoft: "#E7F4EF",
  line: "#DCE8E5",
  lineSoft: "#EDF3F1",
  text: "#12211E",
  textDim: "#4A5B57",
  textMute: "#7A8F8A",
};

const STEPS = ["Who & Where", "The Home", "Publish"];

export default function ListMyFlat() {
  // The CRM's list of areas (lib/areas.js): pick one, never type.
  // The flat's city first; the areas are that city's (lib/cities.js).
  const [city, setCity] = useState(() => siteCity());
  const { names: areaNames } = useAreas(city);
  const { user } = useAuth();
  const navigate = useNavigate();
  const isPhone = useIsPhone();
  const [step, setStep] = useState(0);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState({});
  const [published, setPublished] = useState(null); // { row, matches }
  const [showDashboard, setShowDashboard] = useState(false); // tenant: leads + visit-slots view

  // Step 1 — who & where
  const [postedBy, setPostedBy] = useState(() => posterRoleFor(user));
  const [area, setArea] = useState("");
  const [fullAddress, setFullAddress] = useState("");
  const [landmark, setLandmark] = useState("");
  const [marker, setMarker] = useState(null); // [lat, lng]
  const [resolvingAddr, setResolvingAddr] = useState(false);
  const [landmarkOptions, setLandmarkOptions] = useState([]);

  // Step 2 — the home (Train My Broker parity)
  const [flatType, setFlatType] = useState("2 BHK");
  const [bedrooms, setBedrooms] = useState(2);
  const [bedroomsTouched, setBedroomsTouched] = useState(false);
  // One bathroom per bedroom until it's picked by hand.
  const [bathroomsPicked, setBathrooms] = useState(null);
  const bathrooms = bathroomsPicked ?? bedrooms;
  // "" rather than 0 — the ground floor is a real answer.
  const [floorNumber, setFloorNumber] = useState("");
  const [totalFloors, setTotalFloors] = useState("");
  const [furnishing, setFurnishing] = useState("Semi Furnished");
  const [rent, setRent] = useState("");
  const [deposit, setDeposit] = useState("");
  /** Left blank means "not stated" — the listing then shows no maintenance. */
  const [maintenance, setMaintenance] = useState("");
  const [availableFrom, setAvailableFrom] = useState("");
  const [maxFlatmates, setMaxFlatmates] = useState(0);
  const [flatmatesTouched, setFlatmatesTouched] = useState(false);
  const [genderPref, setGenderPref] = useState("any");
  // Only the occupant types start on; the exclusions are opt-in.
  const [occupantsAllowed, setOccupantsAllowed] = useState([...OCCUPANTS]);
  // Ticked for the poster; theirs to remove. See DEFAULT_POSTING_AMENITIES.
  const [amenities, setAmenities] = useState([...DEFAULT_POSTING_AMENITIES]);
  const [lifestyle, setLifestyle] = useState([]);
  const [houseRules, setHouseRules] = useState([]);

  // Step 3 — describe
  const [title, setTitle] = useState("");
  /** Set once the poster types their own title — after that we never touch it. */
  const [titleTouched, setTitleTouched] = useState(false);
  const [description, setDescription] = useState("");
  const [photoFiles, setPhotoFiles] = useState([]);
  const [photoPreviews, setPhotoPreviews] = useState([]);
  const [uploadMsg, setUploadMsg] = useState("");

  const propertyId = useMemo(() => generatePropertyId(), []);

  useEffect(() => {
    if (!user) navigate(`/auth?next=${encodeURIComponent("/list-my-flat")}`, { replace: true });
  }, [user, navigate]);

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

  const toggleIn = (setter) => (v) =>
    setter((prev) => (prev.includes(v) ? prev.filter((x) => x !== v) : [...prev, v]));

  // The map is the only source of the flat's exact address: whenever the pin
  // moves (map click or address search), reverse-geocode it into a readable
  // address and store both the address text and the coordinates.
  const handleMarkerChange = async (pos) => {
    setMarker(pos);
    if (errors.fullAddress) setErrors((e) => ({ ...e, fullAddress: "" }));
    if (!pos) { setFullAddress(""); setLandmarkOptions([]); setLandmark(""); return; }
    setResolvingAddr(true);
    // Resolve the exact address, and pull nearby named places to offer as landmarks.
    try {
      const [r, near] = await Promise.all([
        reverseGeocode(pos[0], pos[1]),
        nearbyLandmarks(pos[0], pos[1], { limit: 12 }),
      ]);
      setFullAddress(r?.display || "");
      const opts = (near || []).map((n) => n.display);
      setLandmarkOptions(opts);
      // near is already sorted best-first (most prominent place within 1km), so
      // pre-fill the landmark with the top pick; the user can still change it.
      setLandmark(opts[0] || "");
    } catch {
      setFullAddress("");
      setLandmarkOptions([]);
      setLandmark("");
    } finally {
      setResolvingAddr(false);
    }
  };

  // Bulk picker — a multi-selection of photos and videos straight from the
  // gallery. Anything rejected says so; nothing is dropped quietly.
  const addPhotos = (fileList) => {
    const picked = Array.from(fileList || []).filter(isListingMediaFile);
    const tooBig = picked.map(mediaRejectionReason).filter(Boolean);
    const files = picked.filter((f) => !mediaRejectionReason(f));
    setErrors((e) => ({ ...e, photos: tooBig[0] || "" }));
    if (!files.length) return;
    setPhotoFiles((prev) => [...prev, ...files]);
    setPhotoPreviews((prev) => [...prev, ...files.map((f) => URL.createObjectURL(f))]);
  };
  const removePhoto = (i) => {
    setPhotoPreviews((prev) => { URL.revokeObjectURL(prev[i]); return prev.filter((_, idx) => idx !== i); });
    setPhotoFiles((prev) => prev.filter((_, idx) => idx !== i));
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


  // A listing needs at least one piece of media — photo or video, either will
  // do. A video-only listing shows its walkthrough on the card (see coverMedia)
  // rather than an empty box.
  const photoCount = useMemo(() => photoFiles.length, [photoFiles]);

  const validateStep = () => {
    const e = {};
    if (step === 0) {
      if (!area) e.area = "Select the flat's area";
      if (!marker) e.fullAddress = "Drop a pin on the map to set the exact address";
    }
    if (step === 1) {
      if (!rent) e.rent = "Enter the monthly rent";
    }
    if (step === 2 && photoCount === 0) {
      e.photos = "Add at least one photo or a video of your flat";
    }
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const next = () => { if (validateStep()) setStep((s) => Math.min(s + 1, 2)); };
  const back = () => { setErrors({}); setStep((s) => Math.max(s - 1, 0)); };

  // A wizard step is a place, so back returns to the previous question rather
  // than abandoning a half-filled listing. Steps here are 0-based.
  useHistorySteps(step, back);

  const buildDraft = (images = [], coverImageUrl = "") => ({
    propertyId,
    postedBy,
    phone: user?.phone || "",
    city,
    area,
    nearbyAreas: [],
    fullAddress,
    landmark,
    latitude: marker?.[0] ?? null,
    longitude: marker?.[1] ?? null,
    rent,
    deposit,
    maintenance,
    availableFrom,
    flatType,
    bedrooms,
    bathrooms,
    floorNumber,
    totalFloors,
    furnishing,
    maxFlatmates,
    genderPref,
    occupantsAllowed,
    amenities,
    lifestyle,
    houseRules,
    title,
    description,
    images,
    coverImageUrl,
  });

  // The review screen (swipe, reorder, frame the cover) opens before publishing
  // whenever there are photos; `rev` is what it settled.
  const [reviewing, setReviewing] = useState(false);
  const handleSubmit = async (rev) => {
    if (!validateStep()) return;
    if (pickingStills) { setErrors((e) => ({ ...e, photos: "Picking photos from your video — a few seconds, then try again." })); return; }
    if (!rev && photoFiles.some((f) => !isVideoFile(f))) { setReviewing(true); return; }
    setSaving(true);
    setErrors({});
    setUploadMsg("");
    try {
      // 1) Upload the gallery photos, then 2) store the inventory row in the DB.
      let images = [];
      let coverImageUrl = "";
      let uploadSkipped = [];
      if (photoFiles.length) {
        const label = describeMedia(photoFiles.map((f) => (isVideoFile(f) ? "x.mp4" : "x.jpg")));
        setUploadMsg(`Uploading ${label}…`);
        const skipped = [];
        ({ images, coverImageUrl } = await uploadReviewedFiles({
          files: photoFiles, previews: photoPreviews, rev, folder: propertyId,
          onProgress: (d, t) => setUploadMsg(`Uploading ${label}… ${d}/${t}`),
          onFileError: (file, why) => skipped.push(`${file.name || "A file"}: ${why}`),
        }));
        uploadSkipped = skipped;
      }
      setUploadMsg("");
      const row = await createInventoryItem(buildDraft(images, coverImageUrl), user);
      // Map the new flat against every active seeker requirement.
      let matches = [];
      try {
        const requirements = await fetchAllUserRequirements();
        matches = matchListingToRequirements(row, requirements, { min: 40 }).slice(0, 8);
      } catch { /* matching is best-effort */ }
      setPublished({ row, matches, skipped: uploadSkipped });
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      console.error(err);
      setErrors({ submit: err?.message || "Something went wrong while publishing." });
    } finally {
      setSaving(false);
      setUploadMsg("");
    }
  };

  if (!user) return null;

  /* ── Success / mapping screen ── */
  if (published) {
    const { row, matches, skipped = [] } = published;
    const isBroker = postedBy === "broker";
    const isOwner = postedBy === "owner";
    const isTenant = postedBy === "tenant";
    const rewardEligible = WALLET_REWARD_TYPES.includes(flatType);
    const walletAmount = rewardEligible ? WALLET_REWARD_AMOUNT : 0;
    const listingTitle = row.title || title || `${flatType} in ${area || "Bengaluru"}`;
    const successCover = coverMedia([row.cover_image_url, ...(row.images || [])]);
    // A CSS background can't play a video, so a video-only listing gets a real
    // <video> in the same box rather than an empty tile.
    const successCoverIsVideo = isVideoUrl(successCover);
    // Publishing succeeded; a file that didn't make it still has to be said.
    const skippedNote = skipped.length
      ? `${skipped.length} file${skipped.length === 1 ? "" : "s"} didn't upload — ${skipped[0]}`
      : "";

    return (
      <PageShell variant="marketing" overlayOnly className="antialiased" style={{ background: "#f0ebe3" }}>
        <Navbar variant="marketing" />
        <main className="max-w-2xl mx-auto px-4 pb-16 pt-8">
          {skippedNote && (
            <div className="mb-4 p-3 rounded-xl text-[12.5px] font-medium border bg-amber-50 text-amber-800 border-amber-200">
              {skippedNote}. Everything else is live — add it again from My Properties.
            </div>
          )}
          {/* Published confirmation. Rewritten to the owner-flow design: what
              happened, the listing itself, and the two things to do next. */}
          <div style={{ textAlign: "center", padding: "8px 0 4px" }}>
            <div
              style={{
                width: 96, height: 96, borderRadius: "50%", margin: "0 auto 22px",
                background: SUCCESS.teal, display: "grid", placeItems: "center",
                boxShadow: "0 10px 30px rgba(14,124,104,0.28)",
              }}
            >
              <svg width="46" height="46" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                <path d="M20 6L9 17l-5-5" />
              </svg>
            </div>

            <h1 style={{ fontSize: 30, fontWeight: 800, color: SUCCESS.text, margin: "0 0 10px", letterSpacing: "-0.02em" }}>
              Property Posted!
            </h1>
            <p style={{ fontSize: 15, color: SUCCESS.textDim, margin: "0 auto 24px", maxWidth: "34ch", lineHeight: 1.55 }}>
              Your property has been listed successfully and is now live on MovEazy.
            </p>
          </div>

          {/* The listing itself, so it is obvious what went out. */}
          <div style={{ display: "flex", gap: 14, alignItems: "center", background: "#fff", border: `1px solid ${SUCCESS.line}`, borderRadius: 16, padding: 14, marginBottom: 16 }}>
            <div
              style={{
                width: 92, height: 92, borderRadius: 12, flexShrink: 0, position: "relative",
                background: successCover && !successCoverIsVideo ? `url(${successCover}) center/cover` : SUCCESS.lineSoft,
                overflow: "hidden",
              }}
            >
              <span style={{ position: "absolute", top: 7, left: 7, padding: "3px 9px", borderRadius: 999, fontSize: 11, fontWeight: 700, background: SUCCESS.teal, color: "#fff" }}>
                Live
              </span>
            </div>
            <div style={{ minWidth: 0, flex: 1 }}>
              <p style={{ fontSize: 15.5, fontWeight: 800, color: SUCCESS.text, margin: 0, lineHeight: 1.25 }}>{listingTitle}</p>
              <p style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 12.5, color: SUCCESS.textMute, margin: "6px 0 0" }}>
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" /><circle cx="12" cy="10" r="3" /></svg>
                {[row.area, row.city].filter(Boolean).join(", ") || "Bengaluru"}
              </p>
              <p style={{ margin: "8px 0 0", fontSize: 17, fontWeight: 800, color: SUCCESS.text }}>
                ₹{Number(row.rent || 0).toLocaleString("en-IN")}
                <span style={{ fontSize: 12.5, fontWeight: 600, color: SUCCESS.textMute }}> / month</span>
              </p>
              <p style={{ margin: "6px 0 0", fontSize: 11, fontWeight: 700, letterSpacing: "0.06em", color: SUCCESS.textMute }}>
                {row.property_id}
              </p>
            </div>
          </div>

          <div style={{ display: "flex", gap: 11, alignItems: "flex-start", background: SUCCESS.mintSoft, borderRadius: 14, padding: "14px 16px", marginBottom: 18 }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={SUCCESS.teal} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0, marginTop: 1 }}>
              <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z" /><circle cx="12" cy="12" r="3" />
            </svg>
            <p style={{ fontSize: 13.5, color: SUCCESS.textDim, margin: 0, lineHeight: 1.5 }}>
              Your listing is visible to potential tenants and they can now view and request visits.
            </p>
          </div>

          <button
            type="button"
            onClick={() => navigate("/my-properties")}
            style={{
              width: "100%", height: 56, borderRadius: 14, border: "none", cursor: "pointer",
              display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 22px",
              background: SUCCESS.ink, color: "#fff", fontSize: 16, fontWeight: 700, marginBottom: 12,
            }}
          >
            View My Property
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round"><path d="m9 18 6-6-6-6" /></svg>
          </button>

          <button
            type="button"
            onClick={() => window.location.assign("/list-my-flat")}
            style={{
              width: "100%", height: 56, borderRadius: 14, cursor: "pointer",
              display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 22px",
              background: "#F6F1E8", color: SUCCESS.text, border: "none", fontSize: 16, fontWeight: 700, marginBottom: 18,
            }}
          >
            Post Another Property
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round"><path d="m9 18 6-6-6-6" /></svg>
          </button>

          {rewardEligible && (isOwner || isTenant) && (
            <div style={{ display: "flex", gap: 11, alignItems: "flex-start", background: SUCCESS.mintSoft, borderRadius: 14, padding: "14px 16px", marginBottom: 12 }}>
              <span style={{ fontSize: 17, lineHeight: 1 }}>🎁</span>
              <p style={{ fontSize: 13.5, color: SUCCESS.textDim, margin: 0, lineHeight: 1.5 }}>
                You&apos;ve earned <strong style={{ color: SUCCESS.text }}>{fmtWallet(WALLET_REWARD_AMOUNT)}</strong> — credited to your
                wallet once this home is rented through a MovEazy executive.
              </p>
            </div>
          )}

          <div style={{ display: "flex", gap: 11, alignItems: "flex-start", background: SUCCESS.mintSoft, borderRadius: 14, padding: "14px 16px", marginBottom: 18 }}>
            <span style={{ fontSize: 17, lineHeight: 1 }}>🚀</span>
            <p style={{ fontSize: 13.5, color: SUCCESS.textDim, margin: 0, lineHeight: 1.5 }}>
              <strong style={{ color: SUCCESS.text }}>Tip:</strong> Keep your profile updated and respond to tenant
              requests quickly to get better results.
            </p>
          </div>

          {isTenant && (
            <button
              type="button"
              onClick={() => setShowDashboard((v) => !v)}
              style={{
                width: "100%", height: 48, borderRadius: 12, cursor: "pointer", marginBottom: 18,
                background: "#fff", color: SUCCESS.text, border: `1px solid ${SUCCESS.line}`,
                fontSize: 14, fontWeight: 700,
              }}
            >
              {showDashboard ? "Hide matching seekers" : `See ${matches.length || ""} matching seekers`.replace("  ", " ")}
            </button>
          )}

          {isTenant && showDashboard ? (
            <PropertyLeadDashboard
              propertyId={row.property_id}
              listingTitle={listingTitle}
              leads={matches}
              walletAmount={walletAmount}
              rewardEligible={rewardEligible}
              onClose={() => setShowDashboard(false)}
            />
          ) : (
            <>
              {/* Ground-agent verification */}
              <Card>
                <div className="p-6 flex items-start gap-4">
                  <div className="w-11 h-11 rounded-xl shrink-0 flex items-center justify-center" style={{ background: "#fff5f5" }}>
                    <svg className="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke={BRAND_RED} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M9 11l3 3L22 4" /><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" /></svg>
                  </div>
                  <div>
                    <p className="text-[15px] font-extrabold text-gray-900 mb-1">A ground agent will verify your property</p>
                    <p className="text-[13px] text-gray-600 leading-relaxed">
                      One of our MovEazy ground agents will visit <span className="font-semibold">{row.full_address || row.area || "your flat"}</span> to verify the details and photos.
                      We'll call you on <span className="font-semibold">{row.phone || "your number"}</span> to schedule a convenient time. Verified listings get a trust badge and far more enquiries.
                    </p>
                    <span className="inline-block mt-3 px-2.5 py-1 rounded-full text-[11px] font-bold" style={{ background: "#fef9c3", color: "#a16207" }}>
                      Status: Pending verification
                    </span>
                  </div>
                </div>
              </Card>

              {/* Role-specific next step */}
              {isBroker && (
                <>
                  <div className="rounded-2xl overflow-hidden mb-4" style={{ background: "linear-gradient(135deg,#1c1917,#3b2b28)" }}>
                    <div className="p-6">
                      <p className="text-[11px] font-bold uppercase tracking-wide mb-2" style={{ color: "#e0a83b" }}>Listing as a broker?</p>
                      <p className="text-[18px] font-extrabold text-white leading-snug mb-1">Add your <span style={{ color: "#ff6b57" }}>next property</span> in minutes.</p>
                      <p className="text-[13px] mb-4" style={{ color: "rgba(255,255,255,0.72)" }}>
                        The more verified homes you list, the more renters we match you with. Post another property now, or manage everything from your broker dashboard.
                      </p>
                      <div className="flex flex-wrap gap-3">
                        <button type="button" onClick={() => window.location.reload()}
                          className="inline-flex items-center gap-2 px-5 py-3 rounded-xl text-[14px] font-bold text-white"
                          style={{ background: `linear-gradient(135deg,${BRAND_RED},#ef4444)` }}>
                          List another property
                          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden><path d="M5 12h14M13 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" /></svg>
                        </button>
                        <button type="button" onClick={() => navigate("/broker")}
                          className="inline-flex items-center gap-2 px-5 py-3 rounded-xl text-[14px] font-bold"
                          style={{ background: "rgba(255,255,255,0.12)", color: "#fff" }}>
                          Go to broker dashboard
                        </button>
                      </div>
                    </div>
                  </div>
                  <BrokerPlanCard />
                </>
              )}

              {isOwner && (
                <div className="rounded-2xl overflow-hidden mb-4" style={{ background: "linear-gradient(135deg,#1c1917,#3b2b28)" }}>
                  <div className="p-6">
                    <p className="text-[11px] font-bold uppercase tracking-wide mb-2" style={{ color: "#e0a83b" }}>Own more than one place?</p>
                    <p className="text-[18px] font-extrabold text-white leading-snug mb-1">List <span style={{ color: "#ff6b57" }}>another property</span> and reach more renters.</p>
                    <p className="text-[13px] mb-4" style={{ color: "rgba(255,255,255,0.72)" }}>
                      Every home you list gets verified and matched to real seekers. Add your next one in a couple of minutes.
                    </p>
                    <button type="button" onClick={() => window.location.reload()}
                      className="inline-flex items-center gap-2 px-5 py-3 rounded-xl text-[14px] font-bold text-white"
                      style={{ background: `linear-gradient(135deg,${BRAND_RED},#ef4444)` }}>
                      List another property
                      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden><path d="M5 12h14M13 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" /></svg>
                    </button>
                  </div>
                </div>
              )}

              {isTenant && (
                <div className="rounded-2xl overflow-hidden mb-4" style={{ background: "linear-gradient(135deg,#1c1917,#3b2b28)" }}>
                  <div className="p-6">
                    <p className="text-[11px] font-bold uppercase tracking-wide mb-2" style={{ color: "#e0a83b" }}>Moving out yourself?</p>
                    <p className="text-[18px] font-extrabold text-white leading-snug mb-1">Now let us find <span style={{ color: "#ff6b57" }}>your</span> next home.</p>
                    <p className="text-[13px] mb-4" style={{ color: "rgba(255,255,255,0.72)" }}>
                      You're passing this flat on because you're moving somewhere new. Our AI broker learns exactly what you want and hands you a shortlist worth your time — not a search dump.
                    </p>
                    <div className="flex flex-wrap gap-3">
                      <button type="button" onClick={() => navigate("/?find=1")}
                        className="inline-flex items-center gap-2 px-5 py-3 rounded-xl text-[14px] font-bold text-white"
                        style={{ background: `linear-gradient(135deg,${BRAND_RED},#ef4444)` }}>
                        Find my next flat
                        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden><path d="M5 12h14M13 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" /></svg>
                      </button>
                      <button type="button" onClick={() => setShowDashboard(true)}
                        className="inline-flex items-center gap-2 px-5 py-3 rounded-xl text-[14px] font-bold"
                        style={{ background: "rgba(255,255,255,0.12)", color: "#fff" }}>
                        Open property dashboard
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Secondary: who this flat already matches */}
              {matches.length > 0 && (
                <Card>
                  <div className="p-6">
                    <p className="text-[14px] font-extrabold text-gray-900 mb-1">Already matches {matches.length} active seeker{matches.length > 1 ? "s" : ""}</p>
                    <p className="text-[12px] text-gray-500 mb-4">People whose Find My Flat requirements line up with your listing right now.</p>
                    <div className="space-y-2">
                      {matches.map((m, i) => (
                        <div key={i} className="flex items-center justify-between p-3 rounded-xl border border-gray-100 bg-gray-50">
                          <div className="min-w-0">
                            <p className="text-[13px] font-bold text-gray-800 truncate">
                              {seekerHandle(m.requirement, i)}
                            </p>
                            <p className="text-[11px] text-gray-500 truncate">{m.reasons.join(" · ") || "Requirement match"}</p>
                          </div>
                          <span className="shrink-0 ml-3 px-2.5 py-1 rounded-full text-[12px] font-extrabold text-white" style={{ background: m.score >= 80 ? "#16a34a" : m.score >= 60 ? BRAND_RED : "#e0a83b" }}>
                            {m.score}%
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </Card>
              )}

              <div className="flex gap-3">
                <button type="button" onClick={() => navigate("/my-properties")}
                  className="flex-1 py-3.5 rounded-2xl text-[14px] font-bold text-gray-700 border border-gray-200 bg-white">
                  View my listings
                </button>
                <button type="button" onClick={() => window.location.reload()}
                  className="flex-1 py-3.5 rounded-2xl text-[14px] font-bold text-gray-700 border border-gray-200 bg-white">
                  {isBroker ? "List another property" : "List another flat"}
                </button>
              </div>
            </>
          )}
        </main>
        <Footer />
      </PageShell>
    );
  }

  // Phones get their own posting layout. It reports the created row back up so
  // the success screen above stays the one implementation for both layouts —
  // seeding the fields that screen reads (role, flat type, area, title) from
  // the row it just created, since the mobile form holds its own state.
  if (isPhone) {
    return (
      <ListMyFlatMobile
        user={user}
        onPublished={(row, matches) => {
          setPostedBy(row.posted_by || "owner");
          setFlatType(row.flat_type || "");
          setArea(row.area || "");
          setTitle(row.title || "");
          setPublished({ row, matches });
          window.scrollTo({ top: 0, behavior: "smooth" });
        }}
      />
    );
  }

  return (
    <PageShell variant="marketing" overlayOnly className="antialiased" style={{ background: "#f0ebe3" }}>
      <Navbar variant="marketing" />

      <main className="max-w-2xl mx-auto px-4 pb-16 pt-8">
        {/* Step tabs */}
        <div className="flex items-center rounded-full p-1 mb-8" style={{ background: "#1c1917" }}>
          {STEPS.map((s, i) => (
            <button key={s} type="button"
              onClick={() => i < step && setStep(i)}
              className="flex-1 py-2.5 rounded-full text-[13px] font-bold transition-all"
              style={{ background: i === step ? "white" : "transparent", color: i === step ? "#1c1917" : "rgba(255,255,255,0.5)", cursor: i < step ? "pointer" : "default" }}>
              {s}
            </button>
          ))}
        </div>

        {/* ── STEP 1: Who & Where ── */}
        {step === 0 && (
          <div>
            <Card>
              <div className="p-6">
                <p className="text-[15px] font-extrabold text-gray-900 mb-4">Who's posting this flat?</p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {POSTER_ROLES.map(([v, label, sub]) => (
                    <button key={v} type="button" onClick={() => setPostedBy(v)}
                      className="text-left p-3.5 rounded-xl border-2 transition-all"
                      style={{ borderColor: postedBy === v ? BRAND_RED : "#e2e8f0", background: postedBy === v ? "#fff5f5" : "white" }}>
                      <span className="text-[13px] font-extrabold text-gray-900 block mb-0.5">{label}</span>
                      <span className="text-[11px] text-gray-500 leading-tight block">{sub}</span>
                    </button>
                  ))}
                </div>
              </div>
            </Card>

            {/* 1 — Area */}
            <Card>
              <div className="p-6 grid grid-cols-2 gap-4">
                <div>
                  <Label>City</Label>
                  <CitySelect value={city} onChange={(c) => { setCity(c); setArea(""); }} className={inp} />
                </div>
                <div>
                  <Label required>Area</Label>
                  <select value={area} onChange={(e) => setArea(e.target.value)} className={inp}>
                    <option value="">Select a locality…</option>
                    {withCurrent(areaNames, area).map((a) => <option key={a}>{a}</option>)}
                  </select>
                  {errors.area && <p className="text-[11px] text-red-500 mt-1 font-semibold">{errors.area}</p>}
                </div>
              </div>
            </Card>

            {/* 2 — Exact address, map-based */}
            <Card>
              <div className="p-6">
                <p className="text-[14px] font-extrabold text-gray-900 mb-1">
                  Exact Address of the Flat <span className="text-red-500">*</span>
                </p>
                <p className="text-[12px] text-gray-400 mb-3">Search an address or tap the map to drop the pin. This is the flat's exact location — renters see it here on the map.</p>
                <ListingMapPicker city={city} markerPosition={marker} onMarkerChange={handleMarkerChange} height={280} focusQuery={area && area !== "Other" ? `${area}, ${city}` : ""} />
                {marker && (
                  <div className="mt-3 p-3 rounded-xl border border-gray-100 bg-gray-50">
                    <p className="text-[11px] font-bold uppercase tracking-wide text-gray-400 mb-0.5">Pinned address</p>
                    <p className="text-[13px] font-semibold text-gray-800">
                      {resolvingAddr ? "Looking up address…" : (fullAddress || "Address unavailable — the pin location is saved.")}
                    </p>
                    <p className="text-[11px] text-gray-400 mt-1">{marker[0].toFixed(5)}, {marker[1].toFixed(5)}</p>
                  </div>
                )}
                {errors.fullAddress && <p className="text-[11px] text-red-500 mt-2 font-semibold">{errors.fullAddress}</p>}
              </div>
            </Card>

            {/* 3 — Nearby landmark, pre-filled from the map (best place within 1km) */}
            <Card>
              <div className="p-6">
                <Label>Nearby Landmark</Label>
                <select value={landmark} onChange={(e) => setLandmark(e.target.value)}
                  disabled={landmarkOptions.length === 0} className={inp + (landmarkOptions.length === 0 ? " bg-gray-50 cursor-not-allowed text-gray-400" : "")}>
                  <option value="">
                    {resolvingAddr ? "Finding the best landmark nearby…" : landmarkOptions.length === 0 ? "Drop a pin on the map above first…" : "Select a nearby landmark…"}
                  </option>
                  {landmarkOptions.map((o) => <option key={o} value={o}>{o}</option>)}
                </select>
                {landmark && landmarkOptions.length > 0 && (
                  <p className="text-[11px] text-gray-400 mt-1.5">Auto-picked the most prominent spot within 1&nbsp;km — change it if you'd prefer another.</p>
                )}
              </div>
            </Card>
          </div>
        )}

        {/* ── STEP 2: The Home ── */}
        {step === 1 && (
          <div>
            <Card>
              <div className="p-6">
                <p className="text-[14px] font-extrabold text-gray-900 mb-3">Home type</p>
                <div className="flex flex-wrap gap-2 mb-4">
                  {FLAT_TYPES.map((t) => (
                    <Chip key={t} label={t} active={flatType === t} onClick={() => setFlatType(t)} />
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <Label>Bedrooms</Label>
                    <select value={bedrooms} onChange={(e) => { setBedroomsTouched(true); setBedrooms(Number(e.target.value)); }} className={inp}>
                      {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
                    </select>
                  </div>
                  <div>
                    <Label>Floor</Label>
                    <select value={floorNumber} onChange={(e) => setFloorNumber(e.target.value)} className={inp}>
                      <option value="">Not sure</option>
                      <option value="0">Ground</option>
                      {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20].slice(1).map((n) => <option key={n} value={n}>{n}</option>)}
                    </select>
                  </div>
                  <div>
                    <Label>Floors in building</Label>
                    <select value={totalFloors} onChange={(e) => setTotalFloors(e.target.value)} className={inp}>
                      <option value="">Not sure</option>
                      {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20].slice(1).map((n) => <option key={n} value={n}>{n}</option>)}
                    </select>
                  </div>
                  <div>
                    <Label>Bathrooms</Label>
                    <select value={bathrooms} onChange={(e) => setBathrooms(Number(e.target.value))} className={inp}>
                      {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
                    </select>
                  </div>
                </div>
              </div>
            </Card>

            <Card>
              <div className="p-6 grid grid-cols-2 gap-4">
                <div>
                  <Label required>Monthly Rent (₹)</Label>
                  <input type="number" min="0" value={rent} onChange={(e) => setRent(e.target.value)} placeholder="" className={inp} />
                  {errors.rent && <p className="text-[11px] text-red-500 mt-1 font-semibold">{errors.rent}</p>}
                </div>
                <div>
                  <Label>Security Deposit (₹)</Label>
                  <input type="number" min="0" value={deposit} onChange={(e) => setDeposit(e.target.value)} placeholder={autoDepositHint(rent)} className={inp} />
                </div>
                <div>
                  <Label>Monthly maintenance (₹)</Label>
                  <input type="number" min="0" value={maintenance} onChange={(e) => setMaintenance(e.target.value)} placeholder="Optional — leave blank if none" className={inp} />
                </div>
                <div>
                  <Label>Available From</Label>
                  <input type="date" value={availableFrom} onChange={(e) => setAvailableFrom(e.target.value)} className={inp} />
                </div>
                <div>
                  <Label>Furnishing</Label>
                  <select value={furnishing} onChange={(e) => setFurnishing(e.target.value)} className={inp}>
                    {FURNISHINGS.map((f) => <option key={f}>{f}</option>)}
                  </select>
                </div>
                <div>
                  <Label>Max Flatmates</Label>
                  <select value={maxFlatmates} onChange={(e) => { setFlatmatesTouched(true); setMaxFlatmates(Number(e.target.value)); }} className={inp}>
                    {[0, 1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n}</option>)}
                  </select>
                </div>
                <div>
                  <Label>Preferred Tenant Gender</Label>
                  <select value={genderPref} onChange={(e) => setGenderPref(e.target.value)} className={inp}>
                    <option value="any">Co-ed / Any</option>
                    <option value="female">Girls Only</option>
                    <option value="male">Boys Only</option>
                  </select>
                </div>
              </div>
            </Card>

            <Card>
              <div className="p-6">
                <p className="text-[14px] font-extrabold text-gray-900 mb-3">Who can live here?</p>
                <ChipMulti options={OCCUPANT_OPTIONS} selected={occupantsAllowed} onToggle={toggleIn(setOccupantsAllowed)} />
              </div>
            </Card>

            <Card>
              <div className="p-6">
                <p className="text-[14px] font-extrabold text-gray-900 mb-3">Amenities</p>
                <ChipMulti options={MUST_HAVES} selected={amenities} onToggle={toggleIn(setAmenities)} />
              </div>
            </Card>

            <Card>
              <div className="p-6">
                <p className="text-[14px] font-extrabold text-gray-900 mb-3">Lifestyle nearby</p>
                <ChipMulti options={LIFESTYLE} selected={lifestyle} onToggle={toggleIn(setLifestyle)} />
              </div>
            </Card>

            <Card>
              <div className="p-6">
                <p className="text-[14px] font-extrabold text-gray-900 mb-3">House Rules / Tags</p>
                <ChipMulti options={RULE_OPTIONS} selected={houseRules} onToggle={toggleIn(setHouseRules)} />
              </div>
            </Card>
          </div>
        )}

        {/* ── STEP 3: Publish ── */}
        {step === 2 && (
          <div>
            <Card>
              <div className="p-6">
                <div className="mb-4">
                  <Label>Listing Title</Label>
                  <input value={title} onChange={(e) => { setTitleTouched(true); setTitle(e.target.value); }}
                    placeholder="e.g. Bright 2 BHK in HSR" className={inp} />
                </div>
                <div>
                  <Label>Description</Label>
                  <textarea value={description} onChange={(e) => setDescription(e.target.value)}
                    placeholder="Describe the flat, the vibe, and what makes it special…"
                    rows={4} className={inp + " resize-none"} />
                </div>
              </div>
            </Card>

            {/* Photos and video — bulk upload straight from the gallery */}
            <Card>
              <div className="p-6">
                <div className="flex items-center justify-between mb-1">
                  <p className="text-[14px] font-extrabold text-gray-900">Photos &amp; video <span className="text-red-500">*</span></p>
                  <span className="text-[11px] text-gray-400">
                    {describeMedia(photoFiles.map((f) => (isVideoFile(f) ? "x.mp4" : "x.jpg")))}
                  </span>
                </div>
                <p className="text-[12px] text-gray-400 mb-3">
                  Add a few clear photos — select many at once from your gallery. A walkthrough video is
                  welcome too; renters see it after the fourth photo.
                </p>
                {errors.photos && <p className="text-[11px] text-red-500 mb-3 font-semibold">{errors.photos}</p>}

                <label className="block cursor-pointer">
                  <div className="border-2 border-dashed border-gray-200 rounded-xl px-4 py-7 text-center hover:border-red-300 hover:bg-red-50/40 transition-colors">
                    <svg className="w-8 h-8 mx-auto mb-2 text-gray-300" fill="none" stroke="currentColor" strokeWidth="1.6" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5" />
                    </svg>
                    <p className="text-[13px] font-bold text-gray-700">Tap to upload photos or a video</p>
                    <p className="text-[11px] text-gray-400 mt-0.5">JPG, PNG, WEBP up to 15 MB · MP4, MOV up to 60 MB</p>
                  </div>
                  <input type="file" accept="image/*,video/*" multiple className="hidden"
                    onChange={(e) => { addPhotos(e.target.files); e.target.value = ""; }} />
                </label>

                {pickingStills && <p role="status" className="text-[12px] text-gray-500 mt-3">Picking photos from your video…</p>}
                {photoPreviews.length > 0 && (
                  <div className="grid grid-cols-4 gap-2 mt-3">
                    {photoPreviews.map((src, i) => {
                      const video = isVideoFile(photoFiles[i]);
                      // Mirrors coverMedia: the first photo takes the cover, so
                      // a video picked first can't claim it — unless there are
                      // no photos at all, when the video is all there is.
                      const firstPhoto = photoFiles.findIndex((f) => !isVideoFile(f));
                      const isCover = i === (firstPhoto === -1 ? 0 : firstPhoto);
                      return (
                        <div key={src} {...sortPhotos.bind(src)} style={sortPhotos.dragStyle(src)}
                          className="relative aspect-square rounded-lg overflow-hidden border border-gray-200 bg-gray-100">
                          {video ? (
                            <video src={src} className="w-full h-full object-cover pointer-events-none" muted playsInline preload="metadata" />
                          ) : (
                            <img src={src} alt="" draggable={false} className="w-full h-full object-cover pointer-events-none" />
                          )}
                          <button type="button" onClick={() => removePhoto(i)}
                            className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/60 text-white text-[11px] leading-none flex items-center justify-center">×</button>
                          {(video || isCover) && (
                            <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-black/60 text-white text-[9px] font-bold">
                              {isCover ? "COVER" : "VIDEO"}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
                {photoPreviews.length > 1 && (
                  <p className="text-[11px] text-gray-500 mt-2">Drag a photo to change the order — the first one is the cover.</p>
                )}
              </div>
            </Card>

            <Card>
              <div className="p-6">
                <p className="text-[14px] font-extrabold text-gray-900 mb-3">Listing Summary</p>
                <div className="space-y-2 text-[13px] text-gray-600">
                  <Row k="Property ID" v={propertyId} mono />
                  <Row k="Posted by" v={postedBy[0].toUpperCase() + postedBy.slice(1)} />
                  <Row k="Area" v={area || "—"} />
                  <Row k="Address" v={fullAddress || "—"} />
                  <Row k="Landmark" v={landmark || "—"} />
                  <Row k="Type" v={flatType} />
                  <Row k="Rent" v={rent ? `₹${Number(rent).toLocaleString("en-IN")}` : "—"} />
                  <Row k="Location pin" v={marker ? `${marker[0].toFixed(4)}, ${marker[1].toFixed(4)}` : "Not set"} />
                  <Row k="Amenities" v={amenities.length ? `${amenities.length} selected` : "—"} />
                  <Row k="Photos" v={photoPreviews.length ? describeMedia(photoFiles.map((f) => (isVideoFile(f) ? "x.mp4" : "x.jpg"))) : "None"} />
                </div>
              </div>
            </Card>

            {errors.submit && (
              <div className="mb-4 p-4 rounded-xl text-[13px] font-medium border bg-red-50 text-red-700 border-red-200">
                {errors.submit}
              </div>
            )}

            {reviewing && (
              <PhotoReview
                items={fileReviewItems(photoFiles, photoPreviews)}
                confirmLabel="Publish"
                busy={saving}
                onCancel={() => setReviewing(false)}
                onConfirm={async (rev) => { setReviewing(false); await handleSubmit(rev); }}
              />
            )}
            <button type="button" onClick={() => handleSubmit()} disabled={saving}
              className="w-full py-4 rounded-2xl text-[16px] font-bold text-white transition-opacity disabled:opacity-60"
              style={{ background: `linear-gradient(135deg,${BRAND_RED},#ef4444)` }}>
              {saving ? (uploadMsg || "Publishing & matching…") : "Publish Listing →"}
            </button>
          </div>
        )}

        {/* Navigation */}
        <div className="flex justify-between mt-6">
          {step > 0
            ? <button type="button" onClick={back}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl border border-gray-200 bg-white text-[13px] font-bold text-gray-700 hover:bg-gray-50 transition-colors">
                ← Back
              </button>
            : <div />}
          {step < 2 && (
            <button type="button" onClick={next}
              className="flex items-center gap-2 px-6 py-2.5 rounded-xl text-[13px] font-bold text-white transition-opacity hover:opacity-90"
              style={{ background: `linear-gradient(135deg,${BRAND_RED},#ef4444)` }}>
              Continue →
            </button>
          )}
        </div>
      </main>
      <Footer />
    </PageShell>
  );
}

function Row({ k, v, mono }) {
  return (
    <div className="flex justify-between gap-4">
      <span className="shrink-0">{k}</span>
      <span className={`font-semibold text-gray-900 text-right truncate ${mono ? "tracking-wider" : ""}`}>{v}</span>
    </div>
  );
}

const toMin = (hhmm) => {
  // Number("") is 0, so an empty <input type="time"> would otherwise read as
  // midnight and silently generate a full day of slots — demand real HH:MM.
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm ?? "").trim());
  if (!m) return NaN;
  const h = Number(m[1]), min = Number(m[2]);
  return h > 23 || min > 59 ? NaN : h * 60 + min;
};
const toHHMM = (mins) => `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`;

/**
 * property_visit_slots stores one timestamp per bookable slot (no end column),
 * so a "10:00-13:00" window is saved as the individual start times inside it.
 * That keeps seekers booking a precise time instead of a vague range.
 */
function buildTimes(from, to, stepMin) {
  const a = toMin(from), b = toMin(to);
  if (!Number.isFinite(a) || !Number.isFinite(b) || !stepMin || b <= a) return [];
  const out = [];
  for (let t = a; t + stepMin <= b; t += stepMin) out.push(toHHMM(t));
  return out;
}
const fmtDateChip = (ymd) =>
  ymd ? new Date(`${ymd}T00:00`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" }) : "";
const fmtTimeOnly = (iso) =>
  iso ? new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true }) : "";

const fmtSlot = (iso) =>
  iso ? new Date(iso).toLocaleString("en-IN", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true }) : "";

/**
 * Tenant "property dashboard" — shown after a tenant publishes. Leads at the top,
 * a per-property visit-slot editor, and the wallet-credit note.
 */
function DashStat({ label, value, accent }) {
  return (
    <div className="rounded-xl px-3 py-3 text-center border"
      style={accent
        ? { background: "linear-gradient(135deg,#fff5f5,#fef2f2)", borderColor: "#fbcfc4" }
        : { background: "#f8fafc", borderColor: "#e2e8f0" }}>
      <p className="text-[22px] font-extrabold leading-none" style={{ color: accent ? BRAND_RED : "#0f172a" }}>{value}</p>
      <p className="text-[10px] font-bold uppercase tracking-wide text-gray-400 mt-1.5">{label}</p>
    </div>
  );
}

function PropertyLeadDashboard({ propertyId, listingTitle, leads = [], walletAmount, rewardEligible, onClose }) {
  const [slots, setSlots] = useState([]);
  const [fromT, setFromT] = useState("10:00");
  const [toT, setToT] = useState("13:00");
  const [every, setEvery] = useState(60);
  const [capacity, setCapacity] = useState(5);
  const [dates, setDates] = useState([]);
  const [dateDraft, setDateDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState({ type: "", text: "" });
  const [stats, setStats] = useState(null);
  const [visits, setVisits] = useState([]);

  const loadSlots = async () => {
    try { setSlots(await fetchSlotsForProperty(propertyId)); } catch { /* ignore */ }
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (propertyId) loadSlots(); }, [propertyId]);

  // Both are best-effort: their RPCs may not be deployed yet, in which case the
  // lib logs and returns empty, and the panel just shows zeros / "no visits".
  useEffect(() => {
    if (!propertyId) return undefined;
    let alive = true;
    (async () => {
      const [rows, v] = await Promise.all([fetchMyListingStats(), fetchPropertyVisits(propertyId)]);
      if (!alive) return;
      setStats((rows || []).find((r) => r.property_id === propertyId) || null);
      setVisits(v || []);
    })();
    return () => { alive = false; };
  }, [propertyId]);

  const times = useMemo(() => buildTimes(fromT, toT, every), [fromT, toT, every]);
  const willCreate = times.length * dates.length;
  const todayYMD = new Date().toISOString().slice(0, 10);

  const addDate = () => {
    if (!dateDraft) return;
    setDates((d) => (d.includes(dateDraft) ? d : [...d, dateDraft].sort()));
    setDateDraft("");
  };

  // One time window applied across every date the poster picked, then the form
  // resets so another window can be added on top.
  const addSlotGroup = async () => {
    setMsg({ type: "", text: "" });
    if (!times.length) { setMsg({ type: "err", text: "The end time needs to be later than the start time." }); return; }
    if (!dates.length) { setMsg({ type: "err", text: "Add at least one date for this time slot." }); return; }
    setBusy(true);
    let added = 0, skipped = 0;
    try {
      for (const d of dates) {
        for (const t of times) {
          try {
            await addVisitSlot(propertyId, new Date(`${d}T${t}`).toISOString(), capacity);
            added += 1;
          } catch (e) {
            // (property_id, slot_at) is unique - a time that already exists is
            // not a failure, just nothing to do.
            const m = String(e?.message || "").toLowerCase();
            if (m.includes("duplicate") || m.includes("unique")) skipped += 1;
            else throw e;
          }
        }
      }
      await loadSlots();
      setDates([]);
      setMsg({ type: "ok", text: `Added ${added} visit time${added === 1 ? "" : "s"}${skipped ? ` · ${skipped} already existed` : ""}. Add another time slot below if you like.` });
    } catch (e) {
      setMsg({ type: "err", text: e?.message?.includes("row-level") ? "This account can't add slots yet — our team will set them up when they call you." : (e?.message || "Could not add these times.") });
    } finally { setBusy(false); }
  };

  const grouped = useMemo(() => {
    const byDay = new Map();
    for (const s of slots) {
      const iso = s.slot_at || s.slotAt || s.when;
      if (!iso) continue;
      const d = new Date(iso);
      const key = d.toISOString().slice(0, 10);
      if (!byDay.has(key)) byDay.set(key, []);
      byDay.get(key).push({ ...s, _iso: iso, _t: d.getTime() });
    }
    return [...byDay.entries()]
      .map(([key, items]) => ({ key, items: items.sort((a, b) => a._t - b._t) }))
      .sort((a, b) => a.items[0]._t - b.items[0]._t);
  }, [slots]);

  const removeSlot = async (id) => {
    setBusy(true);
    try { await deleteVisitSlot(id); await loadSlots(); } catch { /* ignore */ } finally { setBusy(false); }
  };

  return (
    <>
      <Card>
        <div className="p-6">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wide text-gray-400">Property dashboard</p>
              <p className="text-[15px] font-extrabold text-gray-900 truncate">{listingTitle}</p>
            </div>
            <button type="button" onClick={onClose} className="shrink-0 text-[12px] font-bold text-gray-500 hover:text-gray-800">← Back to summary</button>
          </div>

          {/* Headline numbers. Views/shortlists/likes come from my_listing_stats();
              until that migration is run the RPC 404s and they read 0, which is
              why matches (computed client-side) is the one that always works. */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-5">
            <DashStat label="Matches" value={leads.length} accent />
            <DashStat label="Views" value={stats?.view_count ?? 0} />
            <DashStat label="Shortlists" value={stats?.shortlist_count ?? 0} />
            <DashStat label="Likes" value={stats?.like_count ?? 0} />
          </div>

          {/* Booked visits, nearest first. */}
          <p className="text-[14px] font-extrabold text-gray-900 mb-1">Scheduled visits</p>
          <p className="text-[12px] text-gray-500 mb-3">Times a seeker has actually confirmed, soonest first.</p>
          {visits.length === 0 ? (
            <p className="text-[12px] text-gray-400 mb-5">No visits booked yet.</p>
          ) : (
            <div className="space-y-2 mb-5">
              {visits.map((v, i) => (
                <div key={`${v.slot_at}-${i}`} className="flex items-center justify-between p-3 rounded-xl border border-gray-100 bg-gray-50">
                  <p className="text-[13px] font-bold text-gray-800">{fmtSlot(v.slot_at)}</p>
                  <span className="shrink-0 ml-3 text-[12px] font-bold text-gray-500">
                    {v.visitors} visitor{Number(v.visitors) === 1 ? "" : "s"}
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* Matched seekers last — the long list, below the numbers and visits. */}
          <p className="text-[14px] font-extrabold text-gray-900 mb-1">
            Total matches <span className="text-gray-400 font-bold">({leads.length})</span>
          </p>
          <p className="text-[12px] text-gray-500 mb-3">Seekers whose saved requirements line up with this home.</p>
          {leads.length === 0 ? (
            <p className="text-[12px] text-gray-400">No matches yet — they appear as seekers save requirements.</p>
          ) : (
            <div className="space-y-2">
              {leads.map((m, i) => (
                <div key={i} className="flex items-center justify-between p-3 rounded-xl border border-gray-100 bg-gray-50">
                  <div className="min-w-0">
                    <p className="text-[13px] font-bold text-gray-800 truncate">
                      {seekerHandle(m.requirement, i)}
                    </p>
                    <p className="text-[11px] text-gray-500 truncate">{(m.reasons || []).join(" · ") || "Requirement match"}</p>
                  </div>
                  {Number.isFinite(m.score) && (
                    <span className="shrink-0 ml-3 px-2.5 py-1 rounded-full text-[12px] font-extrabold text-white" style={{ background: m.score >= 80 ? "#16a34a" : m.score >= 60 ? BRAND_RED : "#e0a83b" }}>{m.score}%</span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </Card>

      {/* Visit times */}
      <Card>
        <div className="p-6">
          <p className="text-[14px] font-extrabold text-gray-900 mb-1">Visit times</p>
          <p className="text-[12px] text-gray-500 mb-4">Add the slots when seekers can come see this home. They'll be able to book these.</p>
          <div className="rounded-2xl border border-gray-200 p-4 sm:p-5">
            <p className="text-[12px] font-bold uppercase tracking-wide text-gray-400 mb-3">Add a time slot</p>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <Label>From</Label>
                <input type="time" value={fromT} onChange={(e) => setFromT(e.target.value)} className={inp} />
              </div>
              <div>
                <Label>To</Label>
                <input type="time" value={toT} onChange={(e) => setToT(e.target.value)} className={inp} />
              </div>
              <div>
                <Label>Each visit</Label>
                <select value={every} onChange={(e) => setEvery(Number(e.target.value))} className={inp}>
                  {[15, 30, 45, 60, 90, 120].map((n) => (
                    <option key={n} value={n}>{n < 60 ? `${n} min` : n === 60 ? "1 hour" : `${n / 60} hours`}</option>
                  ))}
                </select>
              </div>
              <div>
                <Label>Seats</Label>
                <select value={capacity} onChange={(e) => setCapacity(Number(e.target.value))} className={inp}>
                  {[1, 2, 3, 4, 5, 8, 10].map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
              </div>
            </div>

            <div className="mt-4">
              <Label>Dates for this time slot</Label>
              <div className="flex gap-2">
                <input
                  type="date"
                  min={todayYMD}
                  value={dateDraft}
                  onChange={(e) => setDateDraft(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addDate(); } }}
                  className={inp}
                />
                <button type="button" onClick={addDate} disabled={!dateDraft}
                  className="h-[46px] shrink-0 px-4 rounded-xl text-[13px] font-bold border border-gray-200 text-gray-700 hover:bg-gray-50 disabled:opacity-50">
                  + Add date
                </button>
              </div>

              {dates.length > 0 && (
                <div className="flex flex-wrap gap-2 mt-3">
                  {dates.map((d) => (
                    <span key={d} className="inline-flex items-center gap-2 pl-3 pr-2 py-1.5 rounded-full text-[12px] font-bold bg-gray-100 text-gray-700">
                      {fmtDateChip(d)}
                      <button type="button" onClick={() => setDates((x) => x.filter((v) => v !== d))}
                        aria-label={`Remove ${fmtDateChip(d)}`}
                        className="w-4 h-4 rounded-full flex items-center justify-center text-gray-500 hover:bg-gray-300 hover:text-gray-900">×</button>
                    </span>
                  ))}
                  <button type="button" onClick={() => setDates([])} className="text-[12px] font-bold text-gray-400 hover:text-gray-600 px-1">Clear all</button>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 mt-4 pt-4 border-t border-gray-100">
              <p className="text-[12px] text-gray-500">
                {times.length === 0
                  ? "Set an end time later than the start time."
                  : dates.length === 0
                    ? <>{times.length} visit{times.length === 1 ? "" : "s"} per day — add the dates to use them on.</>
                    : <>Creates <span className="font-extrabold text-gray-800">{willCreate}</span> visit time{willCreate === 1 ? "" : "s"} · {times[0]}–{toT} on {dates.length} date{dates.length === 1 ? "" : "s"}</>}
              </p>
              <button type="button" onClick={addSlotGroup} disabled={busy || !willCreate}
                className="h-[46px] px-5 rounded-xl text-[13px] font-bold text-white disabled:opacity-60"
                style={{ background: `linear-gradient(135deg,${BRAND_RED},#ef4444)` }}>
                {busy ? "Adding…" : "Add these times"}
              </button>
            </div>
          </div>
          {msg.text && (
            <p className={`text-[12px] mt-2 font-semibold ${msg.type === "ok" ? "text-green-600" : "text-red-500"}`}>{msg.text}</p>
          )}
          <div className="mt-5">
            {slots.length === 0 ? (
              <p className="text-[12px] text-gray-400">No visit times added yet.</p>
            ) : (
              <>
                <p className="text-[12px] font-bold uppercase tracking-wide text-gray-400 mb-2">
                  Added times ({slots.length})
                </p>
                <div className="space-y-3">
                  {grouped.map((g) => (
                    <div key={g.key} className="rounded-xl border border-gray-100 bg-gray-50 p-3">
                      <p className="text-[12px] font-extrabold text-gray-700 mb-2">{fmtDateChip(g.key)}</p>
                      <div className="flex flex-wrap gap-2">
                        {g.items.map((s) => (
                          <span key={s.id} className="inline-flex items-center gap-2 pl-3 pr-2 py-1.5 rounded-full bg-white border border-gray-200 text-[12px] font-bold text-gray-800">
                            {fmtTimeOnly(s._iso)}
                            <button type="button" onClick={() => removeSlot(s.id)} disabled={busy}
                              aria-label={`Remove ${fmtSlot(s._iso)}`}
                              className="w-4 h-4 rounded-full flex items-center justify-center text-gray-400 hover:bg-red-100 hover:text-red-600 disabled:opacity-50">×</button>
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      </Card>

      {/* Wallet credit note */}
      <div className="rounded-2xl p-5 mb-4" style={{ background: "#ecfdf5", border: "1px solid #a7f3d0" }}>
        <div className="flex items-start gap-3">
          <svg className="w-6 h-6 shrink-0" viewBox="0 0 24 24" fill="none" stroke="#16a34a" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M3 7h16a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h12" /><path d="M16 12h.01" /></svg>
          <p className="text-[13px] leading-relaxed" style={{ color: "#065f46" }}>
            {rewardEligible
              ? <>Your <span className="font-extrabold">{fmtWallet(walletAmount)}</span> reward will be <span className="font-semibold">credited to your wallet once this property is sold through our on-ground executive.</span></>
              : <>Cash rewards apply to 1 RK / 1 BHK / room listings. When this home is sold through our on-ground executive, any applicable reward is credited to your wallet.</>}
          </p>
        </div>
      </div>

      <button type="button" onClick={onClose}
        className="w-full py-3.5 rounded-2xl text-[14px] font-bold text-gray-700 border border-gray-200 bg-white">
        Back to summary
      </button>
    </>
  );
}

/**
 * Broker upsell — a ₹1,999/mo guaranteed-leads plan. No payment gateway is wired yet,
 * so the CTA registers interest; the team activates and collects payment on confirmation.
 */
function BrokerPlanCard() {
  const [requested, setRequested] = useState(false);
  return (
    <Card className="!mb-4" >
      <div className="p-6">
        <div className="flex items-center justify-between gap-3 mb-1 flex-wrap">
          <p className="text-[15px] font-extrabold text-gray-900">Guaranteed Leads plan</p>
          <span className="text-[20px] font-extrabold text-gray-900">₹1,999<span className="text-[12px] font-semibold text-gray-400">/month</span></span>
        </div>
        <ul className="text-[13px] text-gray-600 leading-relaxed mb-4 space-y-1.5 mt-2">
          <li className="flex gap-2"><span style={{ color: "#16a34a" }}>✓</span> <span><span className="font-semibold text-gray-800">100 leads guaranteed</span> every month.</span></li>
          <li className="flex gap-2"><span style={{ color: "#16a34a" }}>✓</span> <span>If we don't deliver 100 leads, your <span className="font-semibold text-gray-800">full amount is refunded</span>.</span></li>
          <li className="flex gap-2"><span style={{ color: "#16a34a" }}>✓</span> <span>Priority matching across all your listed properties.</span></li>
        </ul>
        {requested ? (
          <div className="p-3 rounded-xl text-[13px] font-semibold" style={{ background: "#ecfdf5", color: "#065f46", border: "1px solid #a7f3d0" }}>
            Requested — our team will confirm your Guaranteed Leads plan and set up payment.
          </div>
        ) : (
          <button type="button" onClick={() => setRequested(true)}
            className="w-full py-3 rounded-xl text-[14px] font-bold text-white"
            style={{ background: `linear-gradient(135deg,${BRAND_RED},#ef4444)` }}>
            Get the ₹1,999 Guaranteed Leads plan
          </button>
        )}
        <p className="text-[11px] text-gray-400 mt-2">Billed monthly · cancel anytime · 100-lead guarantee or full refund.</p>
      </div>
    </Card>
  );
}
