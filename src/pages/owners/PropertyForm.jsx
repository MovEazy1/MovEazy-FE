/**
 * PRD 07 — fast property onboarding, and the same form for editing.
 *
 * Required: type, BHK, rent, furnishing, locality. Everything else is folded
 * away. "Is it rented right now?" decides where the flat starts: occupied
 * flats stay off moveazy.co.in; vacant ones go live on their first photo
 * unless the owner turns "List on MovEazy" off.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Camera, ChevronDown, ChevronUp, X } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { useOwner } from "./OwnerApp";
import { Chip, Empty, Loading, Switch, TopBar, toast } from "./ownerUi";
import ListingMapPicker from "../../components/ListingMapPicker";
import { FURNISHINGS, withParentArea } from "../../data/preferenceOptions";
import { cityOfArea, useAreas, withCurrent } from "../../lib/areas";
import { BHK_OPTIONS } from "../../lib/partnerFilters";
import { bedroomsOf } from "../../lib/partnerMatch";
import { geocodePlace } from "../../lib/geocode";
import { mediaRejectionReason } from "../../lib/inventory";
import { coverPhoto, orderListingMedia } from "../../lib/listingMedia";
import { isVideoItem, newItem, orderMediaItems, releaseItems, savedItems, uploadMediaItemsKeyed } from "../../lib/mediaItems";
import PhotoReview from "../../components/PhotoReview";
import useVideoSnapshots from "../../hooks/useVideoSnapshots";
import { initialCoverFor, keptCover, photosChanged, savedCoverUrl } from "../../lib/photoReview";
import { autoDepositHint } from "../../lib/deposit";
import { moveByKey, useDragReorder } from "../../hooks/useDragReorder";
import { listingMedia, MediaItem } from "../partners/partnerMedia";
import { createOwnerProperty, friendlyError, listWhenReady, op, updateProperty } from "../../lib/owners";
import { floorLabel, setFlatBuilding } from "../../lib/buildings";
import CitySelect from "../../components/city/CitySelect";
import { normalizeCity, siteCity } from "../../lib/cities";

const FLOOR_OPTIONS = [-1, ...Array.from({ length: 31 }, (_, i) => i)];

const TYPES = ["Apartment", "Independent House", "Villa", "Builder Floor"];

function fromProperty(p) {
  return {
    propertyType: p?.property_type || "Apartment",
    flatType: p?.flat_type || "2 BHK",
    rent: p?.rent ? String(Math.round(p.rent)) : "",
    furnishing: p?.furnishing || "Semi Furnished",
    // The flat's city (lib/cities.js); the Locality list is that city's.
    city: normalizeCity(p?.city) || cityOfArea(p?.area) || siteCity(),
    area: p?.area || "",
    fullAddress: p?.full_address || "",
    latitude: p?.latitude ?? null,
    longitude: p?.longitude ?? null,
    areaSqft: p?.area_sqft ? String(p.area_sqft) : "",
    deposit: p?.deposit ? String(Math.round(p.deposit)) : "",
    availableFrom: p?.available_from ? String(p.available_from).slice(0, 10) : "",
    description: p?.description || "",
    occupied: false,
    list: true,
  };
}

export default function PropertyForm() {
  const { id } = useParams();
  const { byId, properties } = useOwner();
  const existing = id ? byId.get(id) : null;
  if (id && !properties) return <><TopBar title="Edit property" back /><Loading /></>;
  if (id && !existing) return <><TopBar title="Edit property" back /><Empty>That property isn't in your account.</Empty></>;
  return <PropertyFormInner key={existing?.property_id || "new"} existing={existing} />;
}

function PropertyFormInner({ existing }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { reloadProperties, buildings, reloadBuildings } = useOwner();
  const [params] = useSearchParams();
  // Which building the flat is in, and on which floor (owner_buildings.sql).
  const [bld, setBld] = useState(() => existing?.building_id || params.get("building") || "");
  const [floor, setFloor] = useState(() => existing?.floor_number ?? null);
  const fromBuilding = !existing && params.get("building") ? (buildings ?? []).find((b) => b.id === params.get("building")) : null;
  const [f, setF] = useState(() => ({
    ...fromProperty(existing),
    // A new flat added from a building starts where the building is.
    ...(fromBuilding ? {
      area: fromBuilding.area || "", fullAddress: fromBuilding.full_address || "",
      latitude: fromBuilding.latitude ?? null, longitude: fromBuilding.longitude ?? null,
    } : {}),
  }));
  const { names: areaNames } = useAreas(f.city);
  const [more, setMore] = useState(Boolean(existing));
  // Photos already on the listing and ones picked now, in one list in the
  // order renters will see them — drag either anywhere.
  const [media, setMedia] = useState(() => savedItems(existing ? listingMedia(existing) : []));
  const mediaRef = useRef(media);
  mediaRef.current = media;
  useEffect(() => () => releaseItems(mediaRef.current), []);
  const sortMedia = useDragReorder((from, to) => setMedia((cur) => orderMediaItems(moveByKey(cur, from, to, (m) => m.key))));
  const removeMedia = (key) => setMedia((cur) => {
    releaseItems(cur.filter((m) => m.key === key));
    return cur.filter((m) => m.key !== key);
  });
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState("");
  const set = (patch) => setF((cur) => ({ ...cur, ...patch }));
  const pin = useMemo(() => (f.latitude != null ? [Number(f.latitude), Number(f.longitude)] : null), [f.latitude, f.longitude]);

  const validate = () => {
    const e = {};
    if (!f.propertyType) e.propertyType = "Pick a property type";
    if (!f.flatType) e.flatType = "Pick the BHK";
    if (!(Number(f.rent) >= 1000)) e.rent = "Enter the monthly rent";
    if (!f.furnishing) e.furnishing = "Pick furnishing";
    if (!f.area.trim()) e.area = "Which locality is it in?";
    if (f.areaSqft && !(Number(f.areaSqft) >= 100 && Number(f.areaSqft) <= 20000)) e.areaSqft = "Between 100 and 20,000 sq ft";
    if (bld && floor === null) e.floor = "Which floor is it on?";
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const onFiles = (list) => {
    const ok = [];
    for (const file of list) {
      const why = mediaRejectionReason(file);
      if (why) toast(why, "error"); else ok.push(file);
    }
    setMedia((cur) => orderMediaItems([...cur, ...ok.slice(0, Math.max(0, 20 - cur.filter((m) => m.file).length)).map(newItem)]));
  };

  const [reviewing, setReviewing] = useState(false);
  const reviewItems = useMemo(
    () => media.map((m) => ({ key: m.key, src: m.url, isVideo: isVideoItem(m), file: m.file })),
    [media],
  );
  const pickingStills = useVideoSnapshots({
    items: reviewItems,
    onAdd: (files) => setMedia((cur) => orderMediaItems([...files.map(newItem), ...cur])),
    onDrop: (keys) => setMedia((cur) => {
      releaseItems(cur.filter((m) => keys.includes(m.key)));
      return cur.filter((m) => !keys.includes(m.key));
    }),
  });
  /** Save, by way of the review screen when photos were added, removed or reordered. */
  const requestSave = () => {
    if (!validate()) { window.scrollTo(0, 0); return; }
    if (pickingStills) { toast("Picking photos from your video — a few seconds."); return; }
    const before = existing ? listingMedia(existing) : [];
    if (reviewItems.some((m) => !m.isVideo) && photosChanged(reviewItems, before)) setReviewing(true);
    else save();
  };

  // `rev`: what the review screen settled — the order and the framed cover.
  const save = async (rev) => {
    if (!validate()) { window.scrollTo(0, 0); return; }
    setSaving(existing ? "Saving…" : "Adding…");
    try {
      let { latitude, longitude } = f;
      if (latitude == null) {
        const g = await geocodePlace(`${f.area}, ${f.city}`, { city: f.city }).catch(() => null);
        if (g?.ok) { latitude = g.lat; longitude = g.lng; }
      }
      const area = f.area.trim();
      const bedrooms = Math.max(1, Math.floor(bedroomsOf(f.flatType) || 1));
      let pid = existing?.property_id;
      if (!pid) {
        pid = await createOwnerProperty({
          propertyType: f.propertyType, flatType: f.flatType, bedrooms, rent: f.rent, furnishing: f.furnishing,
          city: f.city, area, fullAddress: f.fullAddress, latitude, longitude, areaSqft: f.areaSqft, deposit: f.deposit,
          availableFrom: f.availableFrom || null, description: f.description, title: `${f.flatType} in ${area}`,
          occupied: f.occupied,
        }, user);
        // Before the photos: their upload is what takes it live.
        if (f.list && !f.occupied) await listWhenReady(pid, true).catch(() => null);
      }
      const fresh = media.filter((m) => m.file).length;
      if (fresh) setSaving(`Uploading photos (0/${fresh})…`);
      const list = rev ? rev.order.map((k) => media.find((m) => m.key === k)).filter(Boolean) : media;
      const keyed = await uploadMediaItemsKeyed(list, pid, (d, t) => setSaving(`Uploading photos (${d}/${t})…`),
        (file, msg) => toast(`${file.name}: ${msg}`, "error"));
      const images = orderListingMedia(keyed.map((x) => x.url));
      const chosen = rev?.cover ? list.find((m) => m.key === rev.cover.key) : null;
      if (chosen) setSaving("Framing the cover…");
      const coverUrl = chosen
        ? (await savedCoverUrl({
          cover: rev.cover, source: chosen.file || chosen.url, folder: pid,
          finalUrl: keyed.find((x) => x.key === chosen.key)?.url, existingCoverUrl: existing?.cover_image_url || "",
        })) || coverPhoto(images)
        : keptCover(existing?.cover_image_url || "", images);
      const patch = {
        ...(existing ? {
          property_type: f.propertyType, flat_type: f.flatType, bedrooms, rent: Number(f.rent), furnishing: f.furnishing,
          city: f.city, area, nearby_areas: withParentArea(area, existing.nearby_areas ?? []), full_address: f.fullAddress,
          latitude, longitude, area_sqft: f.areaSqft || "", deposit: f.deposit || "", available_from: f.availableFrom || "",
          description: f.description, title: existing.title || `${f.flatType} in ${area}`,
        } : {}),
        // Sent when anything changed: a photo added, removed or moved, or the cover reframed.
        ...(!existing || rev || images.join("\n") !== listingMedia(existing).join("\n")
          ? { images, cover_image_url: coverUrl } : {}),
      };
      if (Object.keys(patch).length) await updateProperty(pid, patch);
      if (bld !== (existing?.building_id || "") || (bld && floor !== (existing?.floor_number ?? null))) {
        await setFlatBuilding(pid, bld || null, bld ? floor : null);
        await reloadBuildings();
      }
      const now = await reloadProperties();
      const live = (now ?? []).find((x) => x.property_id === pid)?.status === "published";
      toast(existing ? "Saved"
        : f.occupied || !f.list ? "Property added"
          : live ? "Property added — it's live on MovEazy"
            : "Property added — it goes live on MovEazy once it has a photo");
      navigate(op(!existing && bld ? `/buildings/${bld}` : `/properties/${pid}`), { replace: true });
    } catch (e) {
      toast(friendlyError(e, "Could not save the property."), "error");
      setSaving("");
    }
  };

  const err = (k) => errors[k] && <div className="oz-err">{errors[k]}</div>;
  return (
    <>
      <TopBar title={existing ? "Edit Property" : "Add Property"} back />
      <div className="oz-pad">
        <div className="oz-section">
          <h2 className="oz-h2">Basic Details</h2>
          <div className="oz-field">
            <span className="oz-label">Property Type</span>
            <div className="oz-chips">
              {TYPES.map((t) => <Chip key={t} on={f.propertyType === t} onClick={() => set({ propertyType: t })}>{t}</Chip>)}
            </div>{err("propertyType")}
          </div>
          <div className="oz-grid2">
            <div className="oz-field">
              <label className="oz-label" htmlFor="pf-bhk">BHK</label>
              <select id="pf-bhk" className="oz-select" value={f.flatType} onChange={(e) => set({ flatType: e.target.value })}>
                {BHK_OPTIONS.map((t) => <option key={t}>{t}</option>)}
              </select>{err("flatType")}
            </div>
            <div className="oz-field">
              <label className="oz-label" htmlFor="pf-rent">Rent (₹ per month)</label>
              <input id="pf-rent" className="oz-input" inputMode="numeric" placeholder="32000" value={f.rent}
                onChange={(e) => set({ rent: e.target.value.replace(/\D/g, "").slice(0, 7) })} />{err("rent")}
            </div>
          </div>
          <div className="oz-field" style={{ marginBottom: 0 }}>
            <label className="oz-label" htmlFor="pf-furn">Furnishing</label>
            <select id="pf-furn" className="oz-select" value={f.furnishing} onChange={(e) => set({ furnishing: e.target.value })}>
              {FURNISHINGS.map((t) => <option key={t}>{t}</option>)}
            </select>{err("furnishing")}
          </div>
        </div>

        <div className="oz-section">
          <h2 className="oz-h2">Location</h2>
          <div className="oz-field">
            <label className="oz-label" htmlFor="pf-city">City</label>
            <CitySelect id="pf-city" className="oz-select" value={f.city} onChange={(c) => set({ city: c, area: "" })} />
          </div>
          <div className="oz-field">
            <label className="oz-label" htmlFor="pf-area">Locality</label>
            <select id="pf-area" className="oz-select" value={f.area} onChange={(e) => set({ area: e.target.value })}>
              <option value="">Pick the locality</option>
              {withCurrent(areaNames, f.area).map((a) => <option key={a} value={a}>{a}</option>)}
            </select>
            {err("area")}
          </div>
          <ListingMapPicker height={170} city={f.city} focusQuery={f.area ? `${f.area}, ${f.city}` : ""} markerPosition={pin}
            onMarkerChange={([lat, lng]) => set({ latitude: lat, longitude: lng })} />
          <div className="oz-field" style={{ marginTop: 12, marginBottom: 0 }}>
            <label className="oz-label" htmlFor="pf-addr">Full address <span className="oz-hint">(only shared with verified visitors)</span></label>
            <input id="pf-addr" className="oz-input" placeholder="Flat no., building, street" value={f.fullAddress}
              onChange={(e) => set({ fullAddress: e.target.value })} />
          </div>
        </div>

        {(buildings ?? []).length > 0 && (
          <div className="oz-section">
            <h2 className="oz-h2">Building & floor</h2>
            <p className="oz-hint" style={{ margin: "-4px 0 10px" }}>Flats in a building show on its QR page, floor by floor.</p>
            <div className="oz-grid2">
              <div className="oz-field" style={{ marginBottom: 0 }}>
                <label className="oz-label" htmlFor="pf-bld">Building</label>
                <select id="pf-bld" className="oz-select" value={bld} onChange={(e) => setBld(e.target.value)}>
                  <option value="">Not in a building</option>
                  {buildings.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
              </div>
              <div className="oz-field" style={{ marginBottom: 0 }}>
                <label className="oz-label" htmlFor="pf-floor">Floor</label>
                <select id="pf-floor" className="oz-select" value={floor ?? ""} disabled={!bld}
                  onChange={(e) => setFloor(e.target.value === "" ? null : Number(e.target.value))}>
                  <option value="">Pick the floor</option>
                  {FLOOR_OPTIONS.map((n) => <option key={n} value={n}>{floorLabel(n)}</option>)}
                </select>{err("floor")}
              </div>
            </div>
          </div>
        )}

        {!existing && (
          <div className="oz-section">
            <h2 className="oz-h2">Is it rented right now?</h2>
            <div className="oz-grid2">
              <button type="button" className={`oz-cat${f.occupied ? " oz-cat--on" : ""}`} style={{ minHeight: 64 }} onClick={() => set({ occupied: true })}>
                Yes, occupied<span className="oz-hint" style={{ fontWeight: 400 }}>Add tenants next</span>
              </button>
              <button type="button" className={`oz-cat${!f.occupied ? " oz-cat--on" : ""}`} style={{ minHeight: 64 }} onClick={() => set({ occupied: false })}>
                No, it's vacant<span className="oz-hint" style={{ fontWeight: 400 }}>Find a tenant next</span>
              </button>
            </div>
            {!f.occupied && (
              <div className="oz-between" style={{ alignItems: "flex-start", gap: 12, marginTop: 14 }}>
                <span style={{ flex: 1 }}>
                  <strong style={{ fontSize: 15 }}>List on MovEazy</strong>
                  <p className="oz-meta" style={{ margin: "4px 0 0", lineHeight: 1.5 }}>
                    {f.list
                      ? "Goes live on moveazy.co.in and to MovEazy's broker network as soon as it has a photo."
                      : "Stays off MovEazy. You can list it any time from Find a tenant."}
                  </p>
                </span>
                <Switch on={f.list} label="List on MovEazy" onChange={(list) => set({ list })} />
              </div>
            )}
          </div>
        )}

        <div className="oz-section">
          <h2 className="oz-h2">Photos <span className="oz-hint">{media.length} added</span></h2>
          {media.length > 0 && (
            <div className="oz-grid3" style={{ marginBottom: 10 }}>
              {media.map((m, i) => (
                <div key={m.key} className="oz-thumb" {...sortMedia.bind(m.key)}
                  style={{ width: "100%", height: 86, position: "relative", ...sortMedia.dragStyle(m.key) }}>
                  {m.file
                    ? (isVideoItem(m) ? <video src={m.url} muted style={{ pointerEvents: "none" }} /> : <img src={m.url} alt="" draggable={false} style={{ pointerEvents: "none" }} />)
                    : <span style={{ display: "contents", pointerEvents: "none" }}><MediaItem src={m.url} /></span>}
                  {i === 0 && <span style={{ position: "absolute", left: 4, bottom: 4, fontSize: 10, fontWeight: 700, background: "rgba(0,0,0,.6)", color: "#fff", borderRadius: 99, padding: "1px 7px" }}>Cover</span>}
                  <button type="button" aria-label="Remove photo" onClick={() => removeMedia(m.key)}
                    style={{ position: "absolute", top: 4, right: 4, border: 0, borderRadius: 999, background: "rgba(0,0,0,.55)", color: "#fff", width: 24, height: 24, display: "grid", placeItems: "center" }}>
                    <X size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
          {pickingStills && <p className="oz-hint" role="status" style={{ margin: "0 0 10px" }}>Picking photos from your video…</p>}
          {media.length > 1 && <p className="oz-hint" style={{ margin: "0 0 10px" }}>Drag a photo to change the order — the first one is the cover.</p>}
          <label className="oz-btn" style={{ width: "100%", borderStyle: "dashed" }}>
            <Camera size={18} /> Add photos or a video
            <input type="file" accept="image/*,video/*" multiple hidden onChange={(e) => { onFiles([...e.target.files]); e.target.value = ""; }} />
          </label>
          <p className="oz-hint" style={{ margin: "8px 0 0" }}>Our Home Designer also uses these photos to suggest upgrades.</p>
        </div>

        <button type="button" className="oz-btn" style={{ width: "100%", marginBottom: 12 }} onClick={() => setMore((m) => !m)}>
          {more ? <ChevronUp size={18} /> : <ChevronDown size={18} />} More details — size, deposit, availability
        </button>
        {more && (
          <div className="oz-section">
            <div className="oz-grid2">
              <div className="oz-field">
                <label className="oz-label" htmlFor="pf-sqft">Carpet area (sq ft)</label>
                <input id="pf-sqft" className="oz-input" inputMode="numeric" value={f.areaSqft}
                  onChange={(e) => set({ areaSqft: e.target.value.replace(/\D/g, "").slice(0, 5) })} />{err("areaSqft")}
              </div>
              <div className="oz-field">
                <label className="oz-label" htmlFor="pf-dep">Deposit (₹)</label>
                <input id="pf-dep" className="oz-input" inputMode="numeric" value={f.deposit}
                  placeholder={autoDepositHint(f.rent)}
                  onChange={(e) => set({ deposit: e.target.value.replace(/\D/g, "").slice(0, 8) })} />
              </div>
            </div>
            <div className="oz-field">
              <label className="oz-label" htmlFor="pf-from">Available from</label>
              <input id="pf-from" className="oz-input" type="date" value={f.availableFrom} onChange={(e) => set({ availableFrom: e.target.value })} />
            </div>
            <div className="oz-field" style={{ marginBottom: 0 }}>
              <label className="oz-label" htmlFor="pf-desc">Description</label>
              <textarea id="pf-desc" className="oz-textarea" rows={3} value={f.description} onChange={(e) => set({ description: e.target.value })}
                placeholder="Modular kitchen, east-facing balcony, 5 min from the metro…" />
            </div>
          </div>
        )}

        <button type="button" className="oz-btn oz-btn--primary oz-btn--block" onClick={requestSave} disabled={!!saving}>
          {saving || (existing ? "Save changes" : "Add property")}
        </button>
      </div>
      {reviewing && (
        <PhotoReview
          items={reviewItems}
          initialCover={initialCoverFor(reviewItems, existing?.cover_image_url || "")}
          confirmLabel={existing ? "Save" : "Add property"}
          busy={!!saving}
          onCancel={() => setReviewing(false)}
          onConfirm={async (rev) => {
            setMedia((cur) => rev.order.map((k) => cur.find((m) => m.key === k)).filter(Boolean));
            setReviewing(false);
            await save(rev);
          }}
        />
      )}
    </>
  );
}
