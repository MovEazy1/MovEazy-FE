/**
 * Post a flat — one screen, under a minute.
 *
 *   Photos       first: pick from the gallery and they upload in the background
 *                while the rest is filled in (a tick or a retry per photo).
 *   The flat     its or its society's name (optional; the heading everywhere,
 *                lib/flatHeading.js), type, rent, security deposit (2x / 2.5x / 3x / 4x the rent,
 *                rounded to ₹10k, one tap), maintenance (blank = none),
 *                furnishing, locality, Only Family | Only Bachelors (neither =
 *                both), floor and amenities (outside parking, pet friendly
 *                and walkable already ticked) — taps, not typing. 1 BHK and
 *                the last locality used are already selected.
 *   Who sells it every medium — all MovEazy partners and each group — on at
 *                50% of the brokerage to start (ShareMediums); × on all
 *                partners asks first. Not remembered: every flat starts shared.
 *   Done         "It's live!" with the next upload milestone (MilestoneBar) and
 *                any leads it just unlocked.
 *   More         the property's details pasted from WhatsApp (saved as
 *                written), move-in date, the owner's contact —
 *                all optional.
 *
 * Photos reorder by dragging (finger or mouse); the first is the cover.
 *
 * One Publish at the bottom, live as soon as type, rent and locality are set.
 * "Post another" keeps the locality, furnishing and sharing: brokers post
 * several flats from the same area in a row.
 *
 * Edit (/property/:id/edit, "Modify details" on the flat's page): the same
 * form, filled with what's saved — add, remove and reorder photos, frame the
 * cover ("Adjust cover & order"), change any detail, the sharing and the
 * owner — and Save changes. Any flat that is theirs, including the ones
 * MovEazy uploaded for them (partner_listing_edit.sql).
 */
import { coverFirst, flatHeading, flatHeadingWithArea, flatNameOf } from "../../lib/flatHeading";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { linkFlatToRequest } from "../../lib/inventoryHeads";
import {
  Camera, Check, ChevronDown, ChevronLeft, ClipboardPaste, Crop, Link2, Lock, MapPin, RotateCcw, Search, Share2, Sparkles, Users, X,
} from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { usePartner } from "./PartnerApp";
import { fromSharing, shareSummary, toSharing } from "./ShareWithForm";
import ShareMediums, { defaultShare } from "./ShareMediums";
import MilestoneBar from "./MilestoneBar";
import { cleanPasted } from "./PropertyDetailsSheet";
import { Empty, Loading, Sheet, TopBar, WhatsAppIcon, toast } from "./partnerUi";
import { usePartnerCities } from "./useLocalities";
import { useAreas } from "../../lib/areas";
import { matchParts, noAreaMatch, searchAreas } from "../../lib/areaSearch";
import { cityLabel, normalizeCity } from "../../lib/cities";
import ListingMapPicker from "../../components/ListingMapPicker";
import { FURNISHING_CHIPS, HOUSE_TYPES, ROOM_LABEL } from "../../lib/partnerFilters";
import { bedroomsOf, defaultWashrooms } from "../../lib/partnerMatch";
import { geocodePlace } from "../../lib/geocode";
import { generatePropertyId, mediaRejectionReason, uploadInventoryPhotos } from "../../lib/inventory";
import { coverPhoto, isVideoFile, isVideoUrl, orderListingMedia } from "../../lib/listingMedia";
import { resolveMapsLink } from "../../lib/mapLink";
import { normalizeIndianMobile } from "../../lib/mobile";
import {
  PUBLIC_ORIGIN, createPartnerListing, fetchListingForEdit, friendlyError, inr, pp, saveOwnContacts, saveSharing, updatePartnerListing,
} from "../../lib/partners";
import { supabase } from "../../lib/supabase";
import { withParentArea } from "../../data/preferenceOptions";
import { freeLeadsTopup } from "../../lib/partnerTenants";
import { fetchUploadProgress, hasPhoto, justAwarded } from "../../lib/partnerPool";
import PhotoReview from "../../components/PhotoReview";
import { moveByKey, useDragReorder } from "../../hooks/useDragReorder";
import useVideoSnapshots from "../../hooks/useVideoSnapshots";
import { initialCoverFor, keptCover, photosChanged, savedCoverUrl } from "../../lib/photoReview";
import {
  DEFAULT_PARTNER_AMENITIES, FLOOR_CHIPS, POSTING_AMENITIES, depositOptions, maintenanceValue, occupantsFor,
} from "../../lib/postingDetails";

const RENT_CHIPS = [15000, 20000, 25000, 30000, 40000, 50000];
const PREFS_KEY = "mz_partner_post";
const typeLabel = (t) => (t === ROOM_LABEL ? "Room in a shared flat" : t);
/** A photo's kind: a fresh pick has its file, a saved one only its address. */
const WASHROOM_CHIPS = [1, 2, 3, 4];

const newPhoto = (file) => ({ key: `${Date.now()}-${Math.random()}`, file, preview: URL.createObjectURL(file), status: "uploading", url: "" });
const isVid = (p) => (p.file ? isVideoFile(p.file) : isVideoUrl(p.url));
/** occupants_allowed back to the form's choice: "" is both. */
function tenantsOf(list) {
  const l = list ?? [];
  if (l.includes("Family") && !l.includes("Bachelor")) return "Family";
  if (l.includes("Bachelor") && !l.includes("Family")) return "Bachelor";
  return "";
}

function readPrefs() {
  try { return JSON.parse(localStorage.getItem(PREFS_KEY) || "null") || {}; } catch { return {}; }
}
function savePrefs(p) {
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(p)); } catch { /* private tab */ }
}

/** "Modify details": the flat as saved, its sharing and owner, into the same form. */
export function EditProperty() {
  const { id } = useParams();
  const [edit, setEdit] = useState(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [listing, { data: sharing }, { data: contacts }] = await Promise.all([
          fetchListingForEdit(id),
          supabase.rpc("partner_listing_sharing", { p_property: id }),
          supabase.from("partner_property_contacts").select("role,name,phone").eq("property_id", id),
        ]);
        if (!alive) return;
        if (!listing) { setErr("This flat isn't there any more."); return; }
        const owner = (contacts ?? []).find((c) => c.role === "owner") ?? {};
        setEdit({ listing, share: fromSharing(sharing), owner: { name: owner.name || "", phone: owner.phone || "" } });
      } catch (e) {
        if (alive) setErr(friendlyError(e, "Couldn't open this flat."));
      }
    })();
    return () => { alive = false; };
  }, [id]);
  if (err) return <><TopBar title="Modify details" back /><Empty>{err}</Empty></>;
  if (!edit) return <><TopBar title="Modify details" back /><Loading label="Opening the flat…" /></>;
  return <PostFlat edit={edit} />;
}

/** A fresh form each time "Post another" is tapped, carrying the area, furnishing and sharing. */
export default function AddProperty() {
  const [n, setN] = useState(0);
  return <PostFlat key={n} onAnother={() => { setN((x) => x + 1); window.scrollTo(0, 0); }} />;
}

function PostFlat({ onAnother, edit = null }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { groups, reloadInventory, me } = usePartner();
  // The partner's cities (multi_city.sql, partner_multi_city.sql): their own,
  // plus any the CRM gave them. A flat is in one of them — their own unless
  // they pick another (chips above Locality; none for a single-city partner).
  const cities = usePartnerCities();
  const home = me?.city || me?.partner?.city || "Bengaluru";
  const [prefs] = useState(readPrefs);
  const ed = edit?.listing ?? null;
  // From "Flats MovEazy needs" (InventoryRequests.jsx): the request it answers, and its need to start from.
  const [ask] = useState(() => {
    if (ed || typeof window === "undefined") return null;
    const q = new URLSearchParams(window.location.search);
    return q.get("request") ? Object.fromEntries(q.entries()) : null;
  });
  const [city, setCity] = useState(() => normalizeCity(ed?.city) || (ask?.city && cities.includes(normalizeCity(ask.city)) ? normalizeCity(ask.city) : "")
    || (cities.includes(prefs.city) ? prefs.city : "") || home);
  const { names: localities, chips: cityChips, loaded: areasLoaded } = useAreas(city);
  const popularAreas = useMemo(() => cityChips.slice(0, 5), [cityChips]);
  const [pid] = useState(() => ed?.property_id || generatePropertyId());
  // What was saved, to tell whether the photos changed.
  const [savedSrcs] = useState(() => orderListingMedia(coverFirst(ed?.cover_image_url, ed?.images)));

  // { key, file, preview, status, url, why } — a saved photo has no file, only its url.
  const [photos, setPhotos] = useState(() => savedSrcs.map((url) => ({ key: url, url, preview: url, status: "done", file: null })));
  const [type, setTypeRaw] = useState(ed?.flat_type || (HOUSE_TYPES.includes(ask?.type) ? ask.type : "") || "1 BHK");
  // Washrooms follow the type until the partner picks a number themselves.
  const [baths, setBaths] = useState(() => Math.min(4, Number(ed?.bathrooms) || defaultWashrooms(ed?.flat_type || (HOUSE_TYPES.includes(ask?.type) ? ask.type : "") || "1 BHK")));
  const [bathsPicked, setBathsPicked] = useState(false);
  const setType = (t) => { setTypeRaw(t); if (!bathsPicked) setBaths(defaultWashrooms(t)); };
  const [rent, setRent] = useState(ed ? String(Number(ed.rent) || "") : "");
  const [furnishing, setFurnishing] = useState(ed ? ed.furnishing || "" : (FURNISHING_CHIPS.includes(ask?.furnishing) ? ask.furnishing : "") || prefs.furnishing || "");
  const [area, setArea] = useState(() => ed?.area || ask?.area || (normalizeCity(prefs.city || "Bengaluru") === city ? prefs.area || "" : ""));
  const [areaQ, setAreaQ] = useState("");
  const [pin, setPin] = useState(() => (ed && ed.latitude != null && ed.longitude != null ? [Number(ed.latitude), Number(ed.longitude)] : null));
  const [link, setLink] = useState("");
  const [linkState, setLinkState] = useState("");
  const [showMap, setShowMap] = useState(false);
  // Every flat starts shared everywhere at 50% — groups too, once they've loaded.
  const [share, setShare] = useState(() => edit?.share ?? defaultShare(groups ?? []));
  const groupsSeeded = useRef(Boolean(edit) || (groups ?? []).length > 0);
  useEffect(() => {
    if (groupsSeeded.current || !(groups ?? []).length) return;
    groupsSeeded.current = true;
    setShare((cur) => ({ ...cur, groupPct: { ...Object.fromEntries(groups.map((g) => [g.id, 50])), ...cur.groupPct } }));
  }, [groups]);
  const [progress, setProgress] = useState(null);
  const [more, setMore] = useState(Boolean(ed));
  const [x, setX] = useState(() => (ed ? {
    deposit: Number(ed.deposit) > 0 ? String(Number(ed.deposit)) : "",
    availableFrom: ed.available_from || "",
    floor: ed.floor_number == null ? "" : String(ed.floor_number),
    ownerName: edit.owner.name, ownerPhone: edit.owner.phone,
    description: ed.description || "", name: flatNameOf(ed),
  } : { deposit: "", availableFrom: "", floor: "", ownerName: "", ownerPhone: "", description: "", name: "" }));
  const [maintenance, setMaintenance] = useState(ed && Number(ed.maintenance) > 0 ? String(Number(ed.maintenance)) : "");
  const [tenants, setTenants] = useState(ed ? tenantsOf(ed.occupants_allowed) : ""); // "" (both) | "Family" | "Bachelor"
  const [amenities, setAmenities] = useState(ed ? ed.amenities ?? [] : DEFAULT_PARTNER_AMENITIES);
  const [floorMore, setFloorMore] = useState(false);
  const [saving, setSaving] = useState(false);
  const [missing, setMissing] = useState([]);
  const [err, setErr] = useState("");
  const [done, setDone] = useState(null);
  const fileRef = useRef(null);
  const rentRef = useRef(null);
  const photosRef = useRef(photos);
  photosRef.current = photos;
  useEffect(() => () => photosRef.current.forEach((p) => { if (p.file) URL.revokeObjectURL(p.preview); }), []);

  const setMoreField = (patch) => setX((cur) => ({ ...cur, ...patch }));
  // A video with no photos gets stills of its own, picked while it uploads. A
  // photo that failed to upload doesn't count as one.
  const snapItems = useMemo(
    () => photos.filter((p) => isVid(p) || p.status !== "failed").map((p) => ({ key: p.key, src: p.url || p.preview, isVideo: isVid(p), file: p.file })),
    [photos],
  );
  const pickingStills = useVideoSnapshots({
    items: snapItems,
    onAdd: (files) => {
      const items = files.map(newPhoto);
      setPhotos((cur) => [...items, ...cur]);
      items.forEach(upload);
    },
    onDrop: (keys) => keys.forEach(removePhoto),
  });
  const uploading = pickingStills || photos.some((p) => p.status === "uploading");
  const uploaded = photos.filter((p) => p.status === "done").length;
  // Their recent areas still on the list, then the CRM's first chips.
  const recentAreas = useMemo(() => [...new Set([area, ...(prefs.areas || []).filter((a) => localities.includes(a)), ...popularAreas])].filter(Boolean).slice(0, 7), [area, prefs.areas, localities, popularAreas]);
  // As they type, best first (lib/areaSearch.js): "hsr" → HSR, HSR Extension.
  const areaMatches = useMemo(() => searchAreas(areaQ, localities, { limit: 8 }), [areaQ, localities]);
  const pickArea = (a) => { setArea(a); setAreaQ(""); };
  // A remembered area that isn't on this city's list (another city, or switched off) isn't kept for a new flat.
  useEffect(() => {
    if (!ed && areasLoaded && area && !localities.includes(area)) setArea("");
  }, [ed, areasLoaded, area, localities]);
  const switchCity = (c) => {
    if (c === city) return;
    setCity(c);
    setArea("");
    setAreaQ("");
    setPin(null); setLink(""); setLinkState(""); setShowMap(false);
  };
  // "2 BHK in Purva Skywood": what the flat is called everywhere; the area stands in for a name.
  const heading = flatHeading({ flat_type: type, area, title: x.name });
  const ready = Number(rent) >= 1000 && Boolean(area) && Boolean(type);

  /* ── Photos ─────────────────────────────────────────────────────────────── */
  const upload = async (item) => {
    setPhotos((cur) => cur.map((p) => (p.key === item.key ? { ...p, status: "uploading" } : p)));
    let why = "";
    const [url] = await uploadInventoryPhotos([item.file], pid, null, (_f, msg) => { why = msg; });
    setPhotos((cur) => cur.map((p) => (p.key === item.key ? { ...p, status: url ? "done" : "failed", url: url || "", why } : p)));
  };
  const addFiles = (list) => {
    const items = [];
    for (const file of list) {
      const why = mediaRejectionReason(file);
      if (why) { toast(why, "error"); continue; }
      items.push(newPhoto(file));
    }
    const room = Math.max(0, 20 - photos.length);
    const take = items.slice(0, room);
    if (items.length > room) toast("Up to 20 photos per listing.", "error");
    setPhotos((cur) => [...cur, ...take]);
    take.forEach(upload);
  };
  // Editing: the order and framed cover set with "Adjust cover & order", used on Save.
  const [settled, setSettled] = useState(null);
  // Drag to reorder (hooks/useDragReorder): a mouse drags straight away; a finger
  // swipes to scroll past the photos and holds one for a moment to move it. The
  // × and ↻ on a photo stay simple taps.
  const sort = useDragReorder((from, to) => {
    setPhotos((cur) => moveByKey(cur, from, to, (p) => p.key));
    setSettled(null); // the first photo is the cover: a new order asks for its frame again
  });

  const removePhoto = (k) => setPhotos((cur) => {
    const hit = cur.find((p) => p.key === k);
    if (hit?.file) URL.revokeObjectURL(hit.preview);
    return cur.filter((p) => p.key !== k);
  });

  /* ── Location ───────────────────────────────────────────────────────────── */
  const readLink = async (value) => {
    const v = String(value ?? link).trim();
    if (!v) return;
    setLinkState("reading");
    const c = await resolveMapsLink(v);
    if (c) { setPin([c.lat, c.lng]); setLinkState("pinned"); setShowMap(false); } else setLinkState("bad");
  };

  const pasteWhatsApp = async () => {
    try {
      const t = await navigator.clipboard.readText();
      if (t) { setMoreField({ description: cleanPasted(t) }); toast("Pasted"); }
    } catch {
      toast("Long-press the box and tap Paste.");
    }
  };

  /* ── Publish ────────────────────────────────────────────────────────────── */
  // The review screen (swipe, reorder, frame the cover) opens before the first
  // publish whenever there are photos; `rev` is what it settled.
  const [reviewing, setReviewing] = useState(""); // "" | "save" | "adjust"
  const reviewItems = useMemo(
    () => photos.filter((p) => p.status === "done").map((p) => ({ key: p.key, src: p.preview || p.url, isVideo: isVid(p), file: p.file })),
    [photos],
  );
  // The saved frame, while its photo is still the first one.
  const savedFrame = useMemo(() => {
    const c = ed ? initialCoverFor(reviewItems, ed.cover_image_url || "") : null;
    return c && c.key === reviewItems.find((m) => !m.isVideo)?.key ? c : null;
  }, [ed, reviewItems]);
  const publish = async (rev) => {
    if (ed) return saveEdit(rev);
    const need = [];
    if (!(Number(rent) >= 1000)) need.push("rent");
    if (!area) need.push("area");
    setMissing(need);
    if (need.length) {
      document.getElementById(`pf-${need[0]}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
      if (need[0] === "rent") setTimeout(() => rentRef.current?.focus(), 300);
      return;
    }
    if (uploading) { setErr("Photos are still uploading — a few seconds."); return; }
    if (x.ownerPhone && !normalizeIndianMobile(x.ownerPhone)) { setMore(true); setErr("The owner's mobile should be 10 digits."); return; }
    if (!rev && reviewItems.some((m) => !m.isVideo)) { setReviewing("save"); return; }
    setSaving(true);
    setErr("");
    try {
      let [latitude, longitude] = pin || [null, null];
      if (latitude == null) {
        // A listing the map cannot plot is invisible on moveazy.co.in; the locality centre is better than nothing.
        const g = await geocodePlace(`${area}, ${city}`, { city }).catch(() => null);
        if (g?.ok) { latitude = g.lat; longitude = g.lng; }
      }
      const done = photos.filter((p) => p.status === "done");
      const ordered = rev ? rev.order.map((k) => done.find((p) => p.key === k)).filter(Boolean) : done;
      const images = orderListingMedia(ordered.map((p) => p.url));
      const chosen = rev?.cover ? done.find((p) => p.key === rev.cover.key) : null;
      const coverImageUrl = chosen
        ? await savedCoverUrl({ cover: rev.cover, source: chosen.file, finalUrl: chosen.url, folder: pid })
        : "";
      const room = type === ROOM_LABEL;
      const id = await createPartnerListing({
        propertyId: pid,
        postedBy: "broker",
        city,
        propertyType: room ? "Shared Room" : "Apartment",
        flatType: type,
        bedrooms: room ? 1 : Math.max(1, Math.floor(bedroomsOf(type) || 1)),
        bathrooms: baths,
        rent,
        furnishing,
        deposit: x.deposit,
        maintenance: maintenanceValue(maintenance),
        occupantsAllowed: occupantsFor(tenants),
        amenities,
        availableFrom: x.availableFrom || null,
        floorNumber: x.floor,
        area,
        latitude, longitude,
        title: heading,
        description: cleanPasted(x.description),
        images,
        coverImageUrl,
      }, user, toSharing(share));
      if (x.ownerName.trim() || x.ownerPhone.trim()) {
        await saveOwnContacts(id, [{ role: "owner", name: x.ownerName.trim(), phone: normalizeIndianMobile(x.ownerPhone) || "" }]).catch(() => {});
      }
      if (ask?.request) {
        await linkFlatToRequest(ask.request, id).then(() => toast("Linked to MovEazy's request — the team has been told"), () => {});
      }
      savePrefs({ city, area, furnishing, areas: [area, ...(prefs.areas || []).filter((a) => a !== area)].slice(0, 5) });
      reloadInventory();
      setDone({ id, images: images.length, photo: hasPhoto({ images, cover_image_url: coverImageUrl }) });
      fetchUploadProgress().then(setProgress, () => {});
      freeLeadsTopup().then((n) => { if (n > 0) toast(`${n} MovEazy tenant${n === 1 ? " fits" : "s fit"} your flats — see Leads → MovEazy leads`); });
    } catch (e) {
      setErr(friendlyError(e, "Could not post the flat."));
      setSaving(false);
    }
  };

  /** Edit: the flat, its photos and cover, its sharing and owner — saved and live at once. */
  async function saveEdit(revArg) {
    const need = [];
    if (!(Number(rent) >= 1000)) need.push("rent");
    if (!area) need.push("area");
    setMissing(need);
    if (need.length) {
      document.getElementById(`pf-${need[0]}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    if (uploading) { setErr("Photos are still uploading — a few seconds."); return; }
    if (x.ownerPhone && !normalizeIndianMobile(x.ownerPhone)) { setMore(true); setErr("The owner's mobile should be 10 digits."); return; }
    const rev = revArg ?? settled;
    // New or removed photos with no cover chosen yet: frame it first, as when posting.
    if (!rev && photosChanged(reviewItems, savedSrcs) && reviewItems.some((m) => !m.isVideo)) { setReviewing("save"); return; }
    setSaving(true);
    setErr("");
    try {
      let [latitude, longitude] = pin || [null, null];
      if (latitude == null) {
        const g = await geocodePlace(`${area}, ${city}`, { city }).catch(() => null);
        if (g?.ok) { latitude = g.lat; longitude = g.lng; }
      }
      const done = photos.filter((p) => p.status === "done");
      const ordered = rev
        ? [...rev.order.map((k) => done.find((p) => p.key === k)).filter(Boolean), ...done.filter((p) => !rev.order.includes(p.key))]
        : done;
      const images = orderListingMedia(ordered.map((p) => p.url));
      const chosen = rev?.cover ? done.find((p) => p.key === rev.cover.key) : null;
      const coverImageUrl = chosen
        ? (await savedCoverUrl({ cover: rev.cover, source: chosen.file || chosen.url, finalUrl: chosen.url, folder: pid, existingCoverUrl: ed.cover_image_url || "" }))
          || coverPhoto(images)
        : keptCover(ed.cover_image_url || "", images);
      const room = type === ROOM_LABEL;
      await updatePartnerListing(pid, {
        flat_type: type,
        property_type: room ? "Shared Room" : (ed.property_type || "Apartment"),
        bedrooms: room ? 1 : Math.max(1, Math.floor(bedroomsOf(type) || 1)),
        bathrooms: baths,
        rent: Number(rent),
        deposit: Number(x.deposit) || 0,
        maintenance: maintenanceValue(maintenance),
        furnishing,
        area,
        ...(area !== ed.area ? { nearby_areas: withParentArea(area, []) } : {}),
        latitude, longitude,
        occupants_allowed: occupantsFor(tenants),
        amenities,
        available_from: x.availableFrom || null,
        floor_number: x.floor === "" ? null : Number(x.floor),
        title: heading,
        description: cleanPasted(x.description),
        images,
        cover_image_url: coverImageUrl,
      });
      await saveSharing(pid, toSharing(share));
      await saveOwnContacts(pid, [{ role: "owner", name: x.ownerName.trim(), phone: normalizeIndianMobile(x.ownerPhone) || "" }]);
      await reloadInventory();
      toast(hasPhoto({ images, cover_image_url: coverImageUrl }) ? "Saved — your changes are live" : "Saved");
      navigate(pp(`/property/${pid}`), { replace: true });
    } catch (e) {
      setErr(friendlyError(e, "Could not save the changes."));
      setSaving(false);
    }
  }

  if (done) {
    const url = `${PUBLIC_ORIGIN}/property/${done.id}`;
    const msg = `${flatHeadingWithArea({ flat_type: type, area, title: x.name })} — ${inr(rent)}/month${furnishing ? `, ${furnishing.toLowerCase()}` : ""}. Photos and details: ${url}`;
    return (
      <div className="ap">
        <style>{CSS}</style>
        <div className="ap-done">
          <span className="ap-done-ic"><Check size={34} /></span>
          <h1>{done.photo ? "It's live!" : "Saved!"}</h1>
          <p>{heading} · {inr(rent)}/month{done.images ? ` · ${done.images} photo${done.images === 1 ? "" : "s"}` : ""}</p>
          <p className="ap-done-who"><Users size={14} /> {done.photo ? "Live on MovEazy Website · " : "Add a photo to go live on the MovEazy Website · "}{shareSummary(share, groups)}</p>
          {justAwarded(progress).map((m) => (
            <Link key={m.milestone} to={pp("/leads?tab=moveazy")} className="ap-reward">
              🎉 <b>{m.given} fresh leads unlocked</b> — you reached {m.milestone} complete flats. See them now →
            </Link>
          ))}
          {progress && <div style={{ textAlign: "left", marginBottom: 12 }}><MilestoneBar progress={progress} /></div>}
          <div className="ap-pep">
            <b>Partners who upload 10+ flats a day get far more leads.</b>
            There's no limit — the more you upload, the more your flats match our clients' requirements, and the more you earn.
          </div>
          <button type="button" className="pz-btn pz-btn--gold pz-btn--block" onClick={onAnother}>+ Post another flat</button>
          <p className="pz-hint" style={{ margin: "6px 0 16px" }}>Keeps {area}{furnishing ? `, ${furnishing.toLowerCase()}` : ""} and who sees it — just add photos and rent.</p>
          <div className="ap-done-row">
            <a className="pz-btn pz-wa" href={`https://wa.me/?text=${encodeURIComponent(msg)}`} target="_blank" rel="noreferrer"><WhatsAppIcon size={16} /> Send to a client</a>
            <Link className="pz-btn" to={pp(`/property/${done.id}`)} replace>View listing</Link>
          </div>
        </div>
      </div>
    );
  }

  const needs = (k) => missing.includes(k);
  return (
    <div className="ap">
      <style>{CSS}</style>
      <header className="ap-top">
        <button type="button" className="pz-iconbtn" aria-label="Back" onClick={() => navigate(-1)}><ChevronLeft size={24} /></button>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h1>{ed ? "Modify details" : "Post a flat"}</h1>
          <span>{ed ? `${pid} · changes go live as soon as you save` : "Takes under a minute · live on MovEazy at once"}</span>
        </div>
      </header>

      <main className="ap-body">
        {/* Photos */}
        <section className="ap-sec">
          {photos.length === 0 ? (
            <button type="button" className="ap-drop" onClick={() => fileRef.current?.click()}>
              <span className="ap-drop-ic"><Camera size={26} /></span>
              <b>Add photos & videos</b>
              <span>Pick from your gallery — they upload while you fill the rest. A video plays first when the flat is opened.</span>
            </button>
          ) : (
            <>
              <div className="ap-thumbs">
                {photos.map((p) => (
                  <figure key={p.key} data-photo={p.key} className={`ap-thumb ap-drag ${p.status}${sort.dragKey === p.key ? " dragging" : ""}`}
                    {...sort.bind(p.key)} style={sort.dragStyle(p.key)}>
                    {isVid(p) ? <video src={p.preview} muted playsInline /> : <img src={p.preview} alt="" />}
                    {isVid(p) ? <span className="ap-cover">Video</span>
                      : p.key === photos.find((x) => !isVid(x))?.key && <span className="ap-cover">Cover</span>}
                    <span className="ap-state" aria-label={p.status}>
                      {p.status === "uploading" && <i className="ap-spin" />}
                      {p.status === "done" && <Check size={13} />}
                      {p.status === "failed" && <button type="button" onClick={() => upload(p)} aria-label="Retry upload"><RotateCcw size={13} /></button>}
                    </span>
                    <button type="button" className="ap-rm" onClick={() => removePhoto(p.key)} aria-label="Remove photo"><X size={13} /></button>
                  </figure>
                ))}
                {photos.length < 20 && (
                  <button type="button" className="ap-thumb ap-add" onClick={() => fileRef.current?.click()} aria-label="Add more photos or videos"><Camera size={20} /><span>Photo / video</span></button>
                )}
              </div>
              {photos.length > 1 && <p className="ap-drag-hint">To change the order, hold a photo, then drag it. The first 4 photos are the cover photos; a video always plays first when the flat is opened.</p>}
              {ed && reviewItems.some((m) => !m.isVideo) && (
                <button type="button" className="pz-btn pz-btn--sm" style={{ marginTop: 8 }} onClick={() => setReviewing("adjust")} disabled={uploading}>
                  <Crop size={14} /> Adjust cover & order{settled ? " · set" : ""}
                </button>
              )}
              <p className={`ap-photo-state${photos.some((p) => p.status === "failed") ? " bad" : ""}`}>
                {pickingStills ? <><i className="ap-spin" /> Picking photos from your video…</>
                  : uploading ? <><i className="ap-spin" /> Uploading {uploaded}/{photos.length}…</>
                  : photos.some((p) => p.status === "failed") ? "Some didn't upload — tap ↻ to retry, or remove them."
                    : <><Check size={14} /> {uploaded} uploaded</>}
              </p>
            </>
          )}
          <input ref={fileRef} type="file" accept="image/*,video/*" multiple hidden onChange={(e) => { addFiles([...e.target.files]); e.target.value = ""; }} />
        </section>

        {/* The flat */}
        <section className="ap-sec">
          <h2><label htmlFor="pf-name">Flat or society name</label> <span>optional</span></h2>
          <input id="pf-name" className="pz-input" placeholder="e.g. Purva Skywood" value={x.name} autoComplete="off" autoCapitalize="words" enterKeyHint="done"
            onChange={(e) => setMoreField({ name: e.target.value.slice(0, 120) })} />
          {(x.name.trim() || area) && <p className="pz-hint" style={{ margin: "6px 0 0" }}>Shows as “{heading}”</p>}
        </section>

        <section className="ap-sec">
          <h2>Type</h2>
          <div className="ap-chips">
            {(HOUSE_TYPES.includes(type) ? HOUSE_TYPES : [type, ...HOUSE_TYPES]).map((t) => (
              <button key={t} type="button" className={`ap-chip${type === t ? " on" : ""}`} onClick={() => setType(t)}>{t === ROOM_LABEL ? "Room (shared flat)" : t}</button>
            ))}
          </div>
        </section>

        <section className="ap-sec">
          <h2>Washrooms</h2>
          <div className="ap-chips">
            {WASHROOM_CHIPS.map((n) => (
              <button key={n} type="button" className={`ap-chip${baths === n ? " on" : ""}`} aria-pressed={baths === n}
                onClick={() => { setBaths(n); setBathsPicked(true); }}>{n === 4 ? "4+" : n}</button>
            ))}
          </div>
        </section>

        <section className={`ap-sec${needs("rent") ? " need" : ""}`} id="pf-rent">
          <h2>Rent <span>per month</span></h2>
          <label className="ap-money">
            <span>₹</span>
            <input ref={rentRef} inputMode="numeric" placeholder="25,000" aria-label="Monthly rent in rupees" enterKeyHint="done"
              value={rent ? Number(rent).toLocaleString("en-IN") : ""}
              onChange={(e) => { setRent(e.target.value.replace(/\D/g, "").slice(0, 7)); setMissing((m) => m.filter((k) => k !== "rent")); }} />
          </label>
          <div className="ap-chips ap-chips--scroll">
            {RENT_CHIPS.map((r) => (
              <button key={r} type="button" className={`ap-chip ap-chip--sm${Number(rent) === r ? " on" : ""}`}
                onClick={() => { setRent(String(r)); setMissing((m) => m.filter((k) => k !== "rent")); }}>{inr(r)}</button>
            ))}
          </div>
          {needs("rent") && <p className="pz-err">Add the monthly rent.</p>}
        </section>

        <section className="ap-sec">
          <h2>Security deposit</h2>
          <label className="ap-money ap-money--sm">
            <span>₹</span>
            <input inputMode="numeric" placeholder={depositOptions(rent)[2] ? Number(depositOptions(rent)[2].amount).toLocaleString("en-IN") : "75,000"}
              aria-label="Security deposit in rupees" value={x.deposit ? Number(x.deposit).toLocaleString("en-IN") : ""}
              onChange={(e) => setMoreField({ deposit: e.target.value.replace(/\D/g, "").slice(0, 8) })} />
          </label>
          {depositOptions(rent).length > 0 ? (
            <div className="ap-chips ap-chips--scroll">
              {depositOptions(rent).map(({ m, amount }) => (
                <button key={m} type="button" className={`ap-chip ap-chip--sm${Number(x.deposit) === amount ? " on" : ""}`}
                  onClick={() => setMoreField({ deposit: Number(x.deposit) === amount ? "" : String(amount) })}>{m}x · {inr(amount)}</button>
              ))}
            </div>
          ) : <p className="pz-hint" style={{ margin: "6px 0 0" }}>Add the rent to see 2x, 2.5x, 3x and 4x.</p>}
        </section>

        <section className="ap-sec">
          <h2>Maintenance <span>per month</span></h2>
          <label className="ap-money ap-money--sm">
            <span>₹</span>
            <input inputMode="numeric" placeholder="0" aria-label="Monthly maintenance in rupees"
              value={maintenance ? Number(maintenance).toLocaleString("en-IN") : ""}
              onChange={(e) => setMaintenance(e.target.value.replace(/\D/g, "").slice(0, 6))} />
          </label>
          <p className="pz-hint" style={{ margin: "6px 0 0" }}>Leave empty if there's none.</p>
        </section>

        <section className="ap-sec">
          <h2>Furnishing</h2>
          <div className="ap-seg">
            {FURNISHING_CHIPS.map((f) => (
              <button key={f} type="button" className={furnishing === f ? "on" : ""} onClick={() => setFurnishing(furnishing === f ? "" : f)}>{f.replace(" Furnished", "")}</button>
            ))}
          </div>
        </section>

        <section className={`ap-sec${needs("area") ? " need" : ""}`} id="pf-area">
          <h2>Locality</h2>
          {cities.length > 1 && !ed && (
            <div className="ap-seg ap-cities" role="radiogroup" aria-label="City">
              {cities.map((c) => (
                <button key={c} type="button" role="radio" aria-checked={city === c} className={city === c ? "on" : ""} onClick={() => switchCity(c)}>{cityLabel(c)}</button>
              ))}
            </div>
          )}
          <div className="ap-chips">
            {recentAreas.map((a) => <button key={a} type="button" className={`ap-chip${area === a ? " on" : ""}`} onClick={() => setArea(a)}>{a}</button>)}
          </div>
          <div className="pz-search" style={{ marginTop: 10 }}>
            <Search size={17} />
            <input className="pz-input" placeholder={`Another area in ${cityLabel(city)}…`} value={areaQ} onChange={(e) => setAreaQ(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (areaMatches[0]) pickArea(areaMatches[0]); } else if (e.key === "Escape") setAreaQ(""); }}
              enterKeyHint="done" autoComplete="off" autoCorrect="off" spellCheck={false} aria-label={`Search localities in ${cityLabel(city)}`} />
            {areaQ && <button type="button" className="ap-qx" onClick={() => setAreaQ("")} aria-label="Clear search"><X size={15} /></button>}
          </div>
          {areaMatches.length > 0 && (
            <div className="ap-chips" style={{ marginTop: 8 }} role="listbox" aria-label="Matching localities">
              {areaMatches.map((a) => {
                const [pre, hit, post] = matchParts(a, areaQ);
                return <button key={a} type="button" role="option" aria-selected={area === a} className={`ap-chip${area === a ? " on" : ""}`} onClick={() => pickArea(a)}>+ {pre}<b>{hit}</b>{post}</button>;
              })}
            </div>
          )}
          {areaQ.trim().length >= 2 && areaMatches.length === 0 && <p className="pz-hint">{noAreaMatch(areaQ, cityLabel(city))}</p>}
          {pin ? (
            <p className="ap-pinned"><MapPin size={15} /> Exact location pinned
              <button type="button" onClick={() => { setPin(null); setLink(""); setLinkState(""); }} aria-label="Clear pin"><X size={14} /></button></p>
          ) : (
            <div className="ap-pinrow">
              <div className="pz-search" style={{ flex: 1 }}>
                <Link2 size={16} />
                <input className="pz-input" placeholder="Paste Google Maps link (optional)" value={link} inputMode="url"
                  onChange={(e) => { setLink(e.target.value); setLinkState(""); }}
                  onPaste={(e) => { const v = e.clipboardData.getData("text"); setTimeout(() => readLink(v), 0); }}
                  onBlur={() => readLink()} aria-label="Google Maps link" />
              </div>
              <button type="button" className="pz-btn" onClick={() => setShowMap((m) => !m)} aria-label="Pin on map"><MapPin size={17} /></button>
            </div>
          )}
          {linkState === "reading" && <p className="pz-hint">Reading the link…</p>}
          {linkState === "bad" && <p className="pz-err">Couldn't read that link — tap the pin to place it on the map.</p>}
          <p className="ap-private">
            <Lock size={12} /> Only you see the exact location. It's shared with a client only after they schedule a visit — and only when you tap Share location.
          </p>
          {showMap && !pin && (
            <div style={{ marginTop: 10 }}>
              <ListingMapPicker height={220} city={city} focusQuery={area ? `${area}, ${city}` : city} markerPosition={pin}
                onMarkerChange={([lat, lng]) => { setPin([lat, lng]); setShowMap(false); }} />
            </div>
          )}
        </section>

        <section className="ap-sec">
          <h2>Who can live here</h2>
          <div className="ap-seg ap-seg--three">
            {[["", "Both Family and Bachelors"], ["Family", "Only Family"], ["Bachelor", "Only Bachelors"]].map(([k, label]) => (
              <button key={k || "both"} type="button" className={tenants === k ? "on" : ""} aria-pressed={tenants === k}
                onClick={() => setTenants(k)}>{label}</button>
            ))}
          </div>
        </section>

        <section className="ap-sec">
          <h2>Floor</h2>
          <div className="ap-chips">
            {FLOOR_CHIPS.map(([v, label]) => (
              <button key={v} type="button" className={`ap-chip ap-chip--sm${x.floor === v ? " on" : ""}`}
                onClick={() => { setFloorMore(false); setMoreField({ floor: x.floor === v ? "" : v }); }}>{label}</button>
            ))}
            <button type="button" className={`ap-chip ap-chip--sm${Number(x.floor) >= 5 ? " on" : ""}`} onClick={() => setFloorMore(true)}>
              {Number(x.floor) >= 5 ? `${x.floor}th` : "5+"}
            </button>
          </div>
          {(floorMore || Number(x.floor) >= 5) && (
            <select className="pz-select" style={{ marginTop: 8 }} value={Number(x.floor) >= 5 ? x.floor : ""} aria-label="Floor"
              onChange={(e) => setMoreField({ floor: e.target.value })}>
              <option value="">Pick the floor</option>
              {Array.from({ length: 26 }, (_, i) => i + 5).map((n) => <option key={n} value={String(n)}>{n}</option>)}
            </select>
          )}
        </section>

        <section className="ap-sec">
          <h2>Amenities</h2>
          <div className="ap-chips">
            {POSTING_AMENITIES.map(({ label, value }) => {
              const on = amenities.includes(value);
              return (
                <button key={value} type="button" className={`ap-chip ap-chip--sm${on ? " on" : ""}`} aria-pressed={on}
                  onClick={() => setAmenities((cur) => (on ? cur.filter((a) => a !== value) : [...cur, value]))}>{on ? "✓ " : ""}{label}</button>
              );
            })}
          </div>
        </section>

        {/* Who sells it */}
        <section className="ap-sec">
          <h2>Who can close it <span>brokerage share</span></h2>
          {ed && !share.platformOn && (
            <div style={{ background: "#FEF7E6", border: "1px solid #F1D99B", borderRadius: 12, padding: 10, marginBottom: 10 }}>
              <strong style={{ display: "block", color: "#5C3F05", fontSize: 13.5 }}>This inventory is not shared with other partners.</strong>
              <span className="pz-meta" style={{ display: "block", margin: "4px 0 8px" }}>Do you want to share it? Partners&apos; AI Matching sends it to their tenants, and you keep your share of the brokerage.</span>
              <button type="button" className="pz-btn pz-btn--gold pz-btn--sm" onClick={() => setShare({ ...share, platformOn: true, platformPct: 50 })}>Share with all MovEazy partners</button>
            </div>
          )}
          <ShareMediums value={share} onChange={setShare} groups={groups ?? []} />
          <p className="pz-hint" style={{ marginTop: 8 }}>With a photo it's also live on moveazy.co.in. Partners see your name and number only when their tenant likes it.</p>
        </section>

        {/* More, optional */}
        <section className="ap-sec ap-more">
          <button type="button" className="ap-more-h" onClick={() => setMore((m) => !m)} aria-expanded={more}>
            <span><Sparkles size={15} /> More details <small>property details from WhatsApp, move-in, owner</small></span>
            <ChevronDown size={18} style={{ transform: more ? "rotate(180deg)" : "none", transition: "transform .2s" }} />
          </button>
          {more && (
            <div className="ap-more-b">
              <label className="ap-details"><span style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>Add details
                <button type="button" className="pz-btn pz-btn--sm" onClick={pasteWhatsApp}><ClipboardPaste size={14} /> Paste</button></span>
                <textarea className="pz-textarea" rows={5} value={x.description} onChange={(e) => setMoreField({ description: e.target.value.slice(0, 2000) })}
                  placeholder="Paste the content of the property from WhatsApp — this increases the chances of shortlists." />
                <small>{x.description.length ? `${x.description.length}/2000 · saved as you wrote it` : "Amenities, rules, nearby places — everything you'd tell a client."}</small></label>
              <label><span>Available from</span>
                <div className="ap-chips" style={{ marginBottom: 6 }}>
                  <button type="button" className={`ap-chip ap-chip--sm${!x.availableFrom ? " on" : ""}`} onClick={() => setMoreField({ availableFrom: "" })}>Now</button>
                  <input className="pz-input" type="date" style={{ flex: 1, minWidth: 140 }} value={x.availableFrom} onChange={(e) => setMoreField({ availableFrom: e.target.value })} />
                </div></label>
              <label><span>Owner contact <small>only you and MovEazy see it</small></span>
                <div className="ap-two">
                  <input className="pz-input" placeholder="Name" value={x.ownerName} onChange={(e) => setMoreField({ ownerName: e.target.value })} />
                  <input className="pz-input" inputMode="tel" placeholder="Mobile" value={x.ownerPhone} onChange={(e) => setMoreField({ ownerPhone: e.target.value })} />
                </div></label>
            </div>
          )}
        </section>

        {err && <p className="pz-err" role="alert">{err}</p>}
      </main>

      <footer className="ap-foot">
        <div className="ap-sum">
          <b>{typeLabel(type)}{rent ? ` · ${inr(rent)}` : ""}</b>
          <span>{area || "Pick a locality"}{furnishing ? ` · ${furnishing.replace(" Furnished", "")}` : ""} · {photos.length ? `${uploaded} photo${uploaded === 1 ? "" : "s"}` : "no photos"}</span>
        </div>
        <button type="button" className={`pz-btn ${ready ? "pz-btn--gold" : "pz-btn--primary"} ap-publish`} onClick={() => publish()} disabled={saving}>
          {saving ? (ed ? "Saving…" : "Posting…") : uploading && ready ? "Uploading…" : !(Number(rent) >= 1000) ? "Add rent" : ed ? "Save changes" : "Publish"}
        </button>
      </footer>

      {reviewing && (
        <PhotoReview
          items={reviewItems}
          initialCover={ed ? settled?.cover ?? savedFrame : undefined}
          confirmLabel={reviewing === "adjust" ? "Done" : ed ? "Save changes" : "Publish"}
          busy={saving}
          onCancel={() => setReviewing("")}
          onConfirm={async (rev) => {
            setPhotos((cur) => [...rev.order.map((k) => cur.find((p) => p.key === k)).filter(Boolean), ...cur.filter((p) => !rev.order.includes(p.key))]);
            if (reviewing === "adjust") {
              setSettled(rev);
              setReviewing("");
              toast("Cover and order set — tap Save changes");
              return;
            }
            if (ed) setSettled(rev);
            await publish(rev);
            setReviewing("");
          }}
        />
      )}

    </div>
  );
}

const CSS = `
.ap { min-height: 100dvh; display: flex; flex-direction: column; background: var(--bg, #F5F3EE); }
.ap-top { position: sticky; top: 0; z-index: 5; background: var(--noir, #0E0D12); color: #fff; display: flex; align-items: center; gap: 6px; padding: 10px 12px; }
.ap-top .pz-iconbtn { color: #fff; }
.ap-top h1 { margin: 0; font-size: 19px; font-weight: 800; letter-spacing: -0.01em; color: #fff; }
.ap-top span { font-size: 12px; color: var(--gold, #D4A437); font-weight: 600; }
.ap-body { flex: 1; padding: 12px 12px 20px; display: grid; grid-template-columns: minmax(0, 1fr); gap: 10px; align-content: start; }
.ap-sec { background: #fff; border: 1px solid var(--line, #E7E3DA); border-radius: 16px; padding: 14px; transition: border-color .2s, box-shadow .2s; }
.ap-sec.need { border-color: var(--red, #B42318); box-shadow: 0 0 0 3px rgba(180,35,24,.08); }
.ap-sec h2 { font-size: 13px; text-transform: uppercase; letter-spacing: .06em; color: var(--dim, #6B7280); margin: 0 0 10px; font-weight: 800; }
.ap-sec h2 span { text-transform: none; letter-spacing: 0; font-weight: 500; }
.ap-drop { width: 100%; display: grid; justify-items: center; gap: 6px; padding: 22px 16px; border-radius: 14px; border: 2px dashed var(--gold, #D4A437);
  background: linear-gradient(180deg, #FFFBEF, #FFF6DD); color: var(--ink, #16141C); font: inherit; cursor: pointer; }
.ap-drop-ic { width: 52px; height: 52px; border-radius: 16px; background: var(--noir, #0E0D12); color: var(--gold, #D4A437); display: grid; place-items: center; }
.ap-drop b { font-size: 17px; }
.ap-drop span { font-size: 12.5px; color: var(--dim, #6B7280); }
.ap-thumbs { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; }
.ap-thumb { position: relative; margin: 0; aspect-ratio: 1; border-radius: 10px; overflow: hidden; background: #E5E7EB; }
.ap-thumb img, .ap-thumb video { width: 100%; height: 100% !important; object-fit: cover; display: block; }
.ap-thumb.uploading img, .ap-thumb.uploading video { opacity: .55; }
.ap-drag { cursor: grab; user-select: none; -webkit-user-select: none; transition: transform .15s ease, box-shadow .15s ease; }
.ap-drag img, .ap-drag video { pointer-events: none; -webkit-user-drag: none; }
.ap-drag.dragging { cursor: grabbing; transform: scale(1.08); box-shadow: 0 10px 24px rgba(0,0,0,.28); z-index: 3; outline: 2px solid var(--gold, #D4A437); }
.ap-drag-hint { margin: 8px 0 0; font-size: 12px; color: var(--dim, #6B7280); }
.ap-thumb.failed { outline: 2px solid var(--red, #B42318); }
.ap-add { border: 1.5px dashed var(--gold, #D4A437); background: #FFFBEF; color: var(--gold3, #7A5A12); display: grid; place-items: center; align-content: center; gap: 2px;
  font: inherit; font-size: 11px; font-weight: 700; cursor: pointer; }
.ap-cover { position: absolute; left: 4px; top: 4px; background: var(--noir, #0E0D12); color: var(--gold, #D4A437); font-size: 9.5px; font-weight: 800; border-radius: 99px; padding: 1px 6px; }
.ap-state { position: absolute; left: 4px; bottom: 4px; width: 22px; height: 22px; border-radius: 99px; background: #fff; display: grid; place-items: center; color: var(--g, #0B6E4F); box-shadow: 0 2px 8px rgba(0,0,0,.2); }
.ap-thumb.failed .ap-state { color: var(--red, #B42318); }
.ap-state button { border: 0; background: none; color: inherit; display: grid; place-items: center; cursor: pointer; padding: 0; }
.ap-spin { display: inline-block; width: 12px; height: 12px; border-radius: 99px; border: 2px solid var(--gl2, #CBE5D9); border-top-color: var(--g, #0B6E4F); animation: apspin .7s linear infinite; }
@keyframes apspin { to { transform: rotate(360deg); } }
.ap-rm { position: absolute; top: 4px; right: 4px; width: 22px; height: 22px; border-radius: 99px; border: 0; background: rgba(17,24,39,.65); color: #fff; display: grid; place-items: center; cursor: pointer; }
.ap-photo-state { display: flex; align-items: center; gap: 6px; margin: 10px 0 0; font-size: 13px; font-weight: 700; color: var(--g2, #08503A); }
.ap-photo-state.bad { color: var(--red, #B42318); }
.ap-chips { display: flex; flex-wrap: wrap; gap: 7px; align-items: center; }
.ap-chips--scroll { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; margin-top: 12px; }
.ap-chips--scroll::-webkit-scrollbar { display: none; }
.ap-chip { flex: none; border: 1.5px solid var(--line, #E7E3DA); background: #fff; color: var(--ink, #16141C); border-radius: 12px; padding: 10px 14px;
  font: inherit; font-size: 15px; font-weight: 700; cursor: pointer; transition: background .12s, border-color .12s, color .12s; }
.ap-chip:active { transform: scale(.97); }
.ap-chip.on { background: var(--noir, #0E0D12); border-color: var(--noir, #0E0D12); color: #fff; }
.ap-chip--sm { padding: 7px 12px; font-size: 13.5px; border-radius: 99px; }
.ap-money { display: flex; align-items: baseline; gap: 6px; border-bottom: 2px solid var(--gold, #D4A437); padding: 2px 0 8px; }
.ap-money span { font-size: 28px; font-weight: 800; color: var(--dim, #6B7280); }
.ap-money input { flex: 1; min-width: 0; border: 0; outline: 0; font: inherit; font-size: 34px; font-weight: 800; letter-spacing: -0.02em; background: transparent; color: var(--ink, #16141C); }
.ap-seg { display: grid; grid-template-columns: repeat(3, 1fr); gap: 0; border: 1.5px solid var(--line, #E7E3DA); border-radius: 12px; overflow: hidden; }
.ap-seg--two { grid-template-columns: 1fr 1fr; }
.ap-seg--three { grid-template-columns: 1.3fr 1fr 1fr; }
.ap-seg--three button { font-size: 13px; line-height: 1.2; padding-left: 6px; padding-right: 6px; }
.ap-money--sm input { font-size: 24px; }
.ap-seg button { border: 0; border-left: 1px solid var(--line, #E7E3DA); background: #fff; font: inherit; font-size: 14px; font-weight: 700; padding: 11px 6px; cursor: pointer; color: var(--ink, #16141C); }
.ap-seg button:first-child { border-left: 0; }
.ap-seg button.on { background: var(--noir, #0E0D12); color: #fff; }
.ap-cities { display: flex; flex-wrap: wrap; margin-bottom: 10px; }
.ap-cities button { flex: 1 1 0; min-width: 84px; }
.ap-qx { position: absolute; right: 6px; top: 50%; transform: translateY(-50%); width: 32px; height: 32px; display: grid; place-items: center; border: 0; background: none; color: var(--mute, #6B6776); cursor: pointer; }
.ap-qx svg { position: static; transform: none; }
.ap-chip b { font-weight: 800; }
.ap-share-pct { display: flex; justify-content: space-between; align-items: center; margin-top: 10px; font-size: 14px; font-weight: 600; }
.ap-share-pct .pz-select { width: 92px; }
.ap-link { display: inline-flex; align-items: center; gap: 6px; margin-top: 10px; border: 0; background: none; color: var(--g, #0B6E4F); font: inherit; font-size: 13.5px; font-weight: 700; cursor: pointer; padding: 0; }
.ap-pinrow { display: flex; gap: 8px; margin-top: 10px; }
.ap-private { display: flex; align-items: flex-start; gap: 6px; margin: 8px 2px 0; font-size: 12px; line-height: 1.45; color: var(--dim, #6B7280); }
.ap-private svg { flex: none; margin-top: 2px; color: var(--gold3, #7A5A12); }
.ap-pinned { display: flex; align-items: center; gap: 6px; margin: 10px 0 0; font-size: 13.5px; color: var(--g2, #08503A); font-weight: 700; }
.ap-pinned button { border: 0; background: var(--gl, #E4F2EC); border-radius: 99px; width: 24px; height: 24px; display: grid; place-items: center; cursor: pointer; margin-left: auto; }
.ap-more { padding: 0; }
.ap-more-h { width: 100%; display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 14px; border: 0; background: none; font: inherit; cursor: pointer; text-align: left; color: var(--ink, #16141C); }
.ap-more-h span { display: flex; align-items: center; gap: 7px; font-weight: 800; font-size: 15px; flex-wrap: wrap; }
.ap-more-h svg { color: var(--gold, #D4A437); }
.ap-more-h small { font-weight: 500; font-size: 12px; color: var(--dim, #6B7280); flex-basis: 100%; padding-left: 22px; }
.ap-more-b { padding: 0 14px 14px; display: grid; gap: 12px; }
.ap-more-b label { display: grid; gap: 6px; }
.ap-more-b label > span { font-size: 13px; font-weight: 700; }
.ap-more-b label small { font-weight: 500; color: var(--dim, #6B7280); }
.ap-details { background: #FFFBEF; border: 1px solid #F1E2B8; border-radius: 12px; padding: 10px; }
.ap-details .pz-textarea { background: #fff; }
.ap-details > small { font-size: 11.5px; }
.ap-two { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.ap-foot { position: sticky; bottom: 0; z-index: 5; background: #fff; border-top: 1px solid var(--line, #E7E3DA); padding: 10px 12px calc(10px + env(safe-area-inset-bottom));
  display: flex; align-items: center; gap: 10px; box-shadow: 0 -6px 18px rgba(0,0,0,.06); }
.ap-sum { flex: 1; min-width: 0; display: grid; }
.ap-sum b { font-size: 15px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ap-sum span { font-size: 12px; color: var(--dim, #6B7280); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ap-publish { min-width: 128px; min-height: 50px; font-size: 16px; border-radius: 14px; }
.ap-done { padding: 56px 22px 24px; text-align: center; }
.ap-done-ic { width: 76px; height: 76px; border-radius: 99px; background: var(--goldg, linear-gradient(180deg,#F0CF7C,#D4A437)); color: #1F1605; display: grid; place-items: center; margin: 0 auto 16px; animation: appop .4s ease; }
@keyframes appop { 0% { transform: scale(.4); } 70% { transform: scale(1.1); } }
.ap-done h1 { font-size: 30px; margin: 0 0 6px; letter-spacing: -0.02em; }
.ap-done p { color: var(--dim, #6B7280); margin: 0 0 8px; }
.ap-done-who { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 700; color: var(--g2, #08503A) !important; margin-bottom: 20px !important; }
.ap-done-row { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.ap-reward { display: block; margin: 0 0 12px; padding: 12px 14px; border-radius: 14px; background: linear-gradient(135deg,#0B6E4F,#08503A); color: #fff;
  text-decoration: none; font-size: 14px; line-height: 1.45; text-align: left; animation: appop .5s ease; }
.ap-pep { text-align: left; margin: 0 0 16px; padding: 12px 14px; border-radius: 14px; background: #FEF7E6; border: 1px solid #F1D99B; color: #5C3F05;
  font-size: 13px; line-height: 1.5; }
.ap-pep b { display: block; font-size: 14px; margin-bottom: 2px; }
`;
