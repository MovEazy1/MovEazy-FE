/**
 * Inventory list — and the reverse view of the matching engine: open a flat and
 * see every client it fits, ranked. That's how a new listing turns into four
 * WhatsApp messages in a minute.
 */
import FlatCode from "../../components/FlatCode";
import { flatCode } from "../../lib/flatCodes";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useCrm } from "./CrmShell";
import { fetchPartnerListingMap } from "../../lib/partners";
import { matchListingToRequirements } from "../../lib/inventoryMatch";
import {
  SHARE_COMPOSERS,
  channelPropertyLink,
  propertyLink,
  socialShareTitle,
} from "../../lib/crmSettings";
import { groupByPlatform } from "../../lib/marketing";
import { SCOPES } from "../../lib/adminScopes";
import { COLUMNS, listingIdIn, matchesFilters, matchesSearch, optionsFor } from "./propertyColumns";
import { StealDealButton, useWeekSteal } from "./CrmDealsPage";

// One stable empty set, so an unfiltered column does not hand ColumnFilter a
// brand-new Set on every render and re-run its effects for nothing.
const EMPTY = new Set();
import { splitMedia } from "../../lib/listingMedia";
import { mapInventoryToListing } from "../../lib/inventory";
import PropertyModal from "../../components/PropertyModal";
import { fetchBuildingOptions, fetchInternalMap, pocMessage, sourceLabel } from "../../lib/crmPropertyInternal";
import { fetchChainMap } from "../../lib/brokerChain";
import { chainSearchText } from "../../lib/brokerSplit";
import { BrokerChainButton } from "./BrokerChain";
import { whatsappUrl } from "../../lib/crmSettings";
import { formatForDisplay } from "../../lib/mobile";
import { Btn, C, Chip, Empty, ScoreRing, Toast, inr, shortDate } from "./crmUi";
import CrmBuildingPicker from "./CrmBuildingPicker";
import ListingPartner, { usePartnerOptions } from "./CrmListingPartner";
import ThumbImg from "../../components/ThumbImg";
import {
  bySoldOutDesc, markSoldOut, relistProperty, soldOutDate, soldOutMonth, soldOutMonths, todayInIndia,
} from "../../lib/soldOut";

/** Platforms we show first, and what the button says. Anything else follows. */
const PLATFORM_ORDER = ["facebook", "reddit", "instagram", "whatsapp", "linkedin", "twitter"];
const PLATFORM_LABEL = {
  facebook: "Facebook",
  reddit: "Reddit",
  instagram: "Instagram",
  whatsapp: "WhatsApp",
  linkedin: "LinkedIn",
  twitter: "X",
  other: "Other",
};
const PLATFORM_CLASS = { facebook: "crm-btn--fb", reddit: "crm-btn--reddit" };

/**
 * One tracked surface to post this flat to.
 *
 * The name opens the platform's composer with the channel's link already in it;
 * Copy hands over the same link for a surface with no composer worth using — a
 * Facebook group, where the sharer dialog is more friction than pasting.
 *
 * Both carry identical parameters. Which one an agent uses must not change what
 * the dashboard later sees, or the numbers would quietly depend on habit.
 */
function ChannelRow({ channel, listing, title, onPicked }) {
  const [copied, setCopied] = useState(false);
  const link = channelPropertyLink(listing.property_id, channel);
  const composer = SHARE_COMPOSERS[channel.platform];

  const copy = async (e) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard blocked — the composer link still works */
    }
  };

  return (
    <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
      {composer ? (
        <a
          className="crm-btn crm-btn--sm"
          href={composer.build(listing.property_id, title, channel)}
          target="_blank"
          rel="noopener noreferrer"
          onClick={onPicked}
          style={{ textDecoration: "none", flex: 1, justifyContent: "flex-start" }}
          title={link}
        >
          {channel.label}
        </a>
      ) : (
        <span className="crm-btn crm-btn--sm" style={{ flex: 1, justifyContent: "flex-start", cursor: "default" }}
              title={link}>
          {channel.label}
        </span>
      )}
      <button type="button" className="crm-btn crm-btn--sm" onClick={copy}
              title={`Copy the tracked link for ${channel.label}`}>
        {copied ? "✓" : "Copy"}
      </button>
    </div>
  );
}

/**
 * Post a flat to a marketing channel.
 *
 * One button per platform; opening it lists that platform's channels, because
 * "posted to Facebook" is not an answer anyone can act on — the page, the
 * founder's profile and Rishav's group are three different audiences with three
 * different costs, and the whole point of /marketing is telling them apart.
 * Picking one stamps its utm_campaign on the link, which is the key a signup is
 * credited by weeks later.
 *
 * The list comes from the database, so a channel added in /superadmin appears
 * here with no deploy. A platform with no channels yet still gets its plain
 * button, attributed to the platform and nothing finer — worse, but not broken.
 *
 * Only published listings get any of this. A paused or rented flat posted to a
 * public feed outlives the share: the post stays up, and people keep arriving
 * at something they cannot rent.
 */
/**
 * Up to four photos of a flat, as a 2x2 the width of an id.
 *
 * The id column was a column of MZ- codes. Nobody recognises a flat from its
 * code, so finding one meant opening rows until the right one appeared — the
 * photos are what an agent actually recognises, and they cost one cell.
 *
 * Videos are dropped: a listing's media array holds both, and a <video> in a
 * 54px tile is a black square. The id stays underneath, because it is what the
 * search box matches and what every share link and WhatsApp message quotes.
 */
/**
 * A tick-list of every value this column actually holds.
 *
 * Options come from the rows the search box and status chips already left, not
 * from the whole table — a filter offering areas that cannot appear is one that
 * returns nothing and says nothing about why. They deliberately do not narrow
 * as sibling columns are ticked: options vanishing underneath somebody while
 * they are still choosing is worse than an occasional empty result.
 */
function ColumnFilter({ column, values, picked, onChange }) {
  const [open, setOpen] = useState(false);
  const [needle, setNeedle] = useState("");
  const box = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", away);
    window.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", away);
      window.removeEventListener("keydown", esc);
    };
  }, [open]);

  const shown = needle
    ? values.filter((v) => v.toLowerCase().includes(needle.trim().toLowerCase()))
    : values;

  const toggle = (v) => {
    const next = new Set(picked);
    if (next.has(v)) next.delete(v); else next.add(v);
    onChange(next);
  };

  const on = picked.size > 0;

  return (
    <span ref={box} style={{ position: "relative", display: "inline-block" }}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="crm-btn crm-btn--sm"
        style={{
          fontWeight: 600, padding: "2px 7px", gap: 4,
          borderColor: on ? C.accent : undefined, color: on ? C.accent : undefined,
        }}
        title={`Filter by ${column.label}`}
      >
        {on ? `${picked.size} picked` : "All"}
        <span aria-hidden="true" style={{ fontSize: 9 }}>▾</span>
      </button>

      {open && (
        <span
          className="crm-pop"
          style={{
            position: "absolute", top: "calc(100% + 4px)", left: 0, zIndex: 60,
            width: 218, maxHeight: 280, overflow: "auto", padding: 8,
            background: C.bg, border: `1px solid ${C.line}`, borderRadius: 10,
            boxShadow: "0 12px 30px rgba(4,33,29,0.14)",
            display: "flex", flexDirection: "column", gap: 6,
          }}
        >
          {values.length > 8 && (
            <input
              className="crm-input"
              style={{ fontSize: 11.5, padding: "5px 8px" }}
              placeholder={`Search ${column.label.toLowerCase()}…`}
              value={needle}
              onChange={(e) => setNeedle(e.target.value)}
              autoFocus
            />
          )}

          <span style={{ display: "flex", gap: 6 }}>
            <Btn sm onClick={() => onChange(new Set(shown))}>All shown</Btn>
            <Btn sm onClick={() => onChange(new Set())} disabled={!on}>Clear</Btn>
          </span>

          {shown.length === 0 ? (
            <span className="crm-mute" style={{ fontSize: 11 }}>Nothing matches.</span>
          ) : (
            shown.map((v) => (
              <label
                key={v}
                style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 11.5, cursor: "pointer" }}
              >
                <input type="checkbox" checked={picked.has(v)} onChange={() => toggle(v)} />
                <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {v}
                </span>
              </label>
            ))
          )}
        </span>
      )}
    </span>
  );
}

function PropertyThumbs({ listing, onOpen }) {
  // The cover is normally also the first image. Without the dedupe it was
  // shown twice and keyed twice — React drops or repeats children that share
  // a key when the list re-renders.
  const { photos } = splitMedia([...new Set([listing.cover_image_url, ...(listing.images ?? [])].filter(Boolean))]);
  const shown = photos.slice(0, 4);

  return (
    <button
      type="button"
      onClick={onOpen}
      title={`Open ${flatCode(listing.property_id)}`}
      style={{
        display: "flex", flexDirection: "column", gap: 4, padding: 0,
        background: "none", border: "none", cursor: "pointer", textAlign: "left",
      }}
    >
      {shown.length ? (
        <span
          style={{
            display: "grid", width: 54, height: 54, borderRadius: 7, overflow: "hidden",
            // One photo fills the tile; two, three or four share it, so a
            // half-photographed listing never renders as gaps.
            gridTemplateColumns: shown.length === 1 ? "1fr" : "1fr 1fr",
            gridTemplateRows: shown.length <= 2 ? "1fr" : "1fr 1fr",
            gap: 1, background: C.line, flex: "none",
          }}
        >
          {shown.map((src, i) => (
            <ThumbImg
              key={src}
              src={src}
              alt=""
              style={{
                width: "100%", height: "100%", objectFit: "cover", display: "block",
                background: C.surfaceAlt,
                // Three photos: the first takes the full left column, so the
                // odd one out is the feature rather than a gap.
                ...(shown.length === 3 && i === 0 ? { gridRow: "span 2" } : {}),
              }}
            />
          ))}
        </span>
      ) : (
        <span
          className="crm-mute"
          style={{
            width: 54, height: 54, borderRadius: 7, background: C.surfaceAlt, flex: "none",
            display: "flex", alignItems: "center", justifyContent: "center", fontSize: 9.5,
          }}
        >
          no photo
        </span>
      )}
      <span className="crm-num" style={{ color: C.accent, fontSize: 10.5, fontWeight: 600 }}>
        <FlatCode id={listing.property_id} />
      </span>
    </button>
  );
}

/**
 * Message whoever holds the keys.
 *
 * The number comes from inventory_private, which no signed-out visitor and no
 * tenant account can read — see lib/crmPropertyInternal.js. It is never put in
 * the listing row, so it cannot travel with a share link or a property card.
 *
 * Styled apart from the tenant-facing WhatsApp buttons elsewhere in the CRM, on
 * purpose: on a screen with both, which side of the deal a button messages is
 * the one thing worth being unable to get wrong.
 */
function PocMessage({ listing, internal, canEdit }) {
  if (!internal) {
    // No row at all — the listing predates these fields, or nobody filled them
    // in. Say so where the answer is, rather than showing nothing.
    return canEdit ? (
      <Link
        to={`/crm/properties/${listing.property_id}/edit`}
        className="crm-btn crm-btn--sm"
        style={{ textDecoration: "none", borderStyle: "dashed" }}
        title="No internal contact recorded for this listing"
      >
        + POC
      </Link>
    ) : null;
  }

  const href = whatsappUrl(
    internal.poc_phone,
    pocMessage({
      pocName: internal.poc_name,
      propertyId: listing.property_id,
      title: listing.title,
      area: listing.area,
    }),
  );
  const who = [internal.poc_name || sourceLabel(internal.source),
               internal.poc_phone ? formatForDisplay(internal.poc_phone) : ""]
    .filter(Boolean).join(" · ");

  if (!href) {
    return (
      <span className="crm-chip" style={{ pointerEvents: "none", fontSize: 10, borderColor: C.gold, color: C.gold }}
            title={`Via ${sourceLabel(internal.source)} — no POC number recorded`}>
        no POC no.
      </span>
    );
  }

  return (
    <a
      className="crm-btn crm-btn--sm crm-btn--wa"
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      style={{ textDecoration: "none" }}
      title={`Internal — message the POC for ${flatCode(listing.property_id)}: ${who} (via ${sourceLabel(internal.source)})`}
    >
      POC
    </a>
  );
}

/**
 * Sold out, straight from the list: the day it went (today unless somebody
 * says otherwise — flats are often let days before anyone tells us), and the
 * way back if it falls through. The date is what "sold out in October" is
 * counted by, so it is asked for here rather than left to the edit form.
 */
function SoldOut({ listing, canEdit, onDone, onToast }) {
  const [open, setOpen] = useState(false);
  const [day, setDay] = useState("");
  const [busy, setBusy] = useState(false);
  const today = todayInIndia();
  const yearAgo = todayInIndia(new Date(Date.now() - 365 * 864e5));

  // A partner deleted it from their inventory (partner app): kept here, off the site; Restore puts it back.
  if (listing.status === "deleted") {
    const restore = async () => {
      if (!window.confirm(`Restore ${flatCode(listing.property_id)}? It goes back on the site and into the partner's inventory.`)) return;
      setBusy(true);
      try {
        await relistProperty(listing.property_id);
        onToast(`${flatCode(listing.property_id)} is restored.`);
        onDone({ status: "published" });
      } catch (e) {
        onToast(e.message || "Couldn't restore it.", "error");
      } finally {
        setBusy(false);
      }
    };
    return (
      <>
        <span className="crm-chip crm-chip--bad" style={{ pointerEvents: "none" }} title="Deleted by the partner in their app">Deleted by partner</span>
        {canEdit && <Btn sm onClick={restore} disabled={busy}>{busy ? "…" : "Restore"}</Btn>}
      </>
    );
  }
  if (listing.status === "rented") {
    const when = soldOutDate(listing.sold_out_at);
    const relist = async () => {
      if (!window.confirm(`Put ${flatCode(listing.property_id)} back on the market? It will show on the site again.`)) return;
      setBusy(true);
      try {
        await relistProperty(listing.property_id);
        onToast(`${flatCode(listing.property_id)} is back on the market.`);
        onDone({ status: "published", sold_out_at: null, sold_out_by: "" });
      } catch (e) {
        onToast(e.message || "Couldn't relist it.", "error");
      } finally {
        setBusy(false);
      }
    };
    return (
      <>
        <span className="crm-chip" style={{ pointerEvents: "none", borderColor: C.gold, color: C.gold, fontWeight: 600 }}
          title={listing.sold_out_by ? `Marked by ${listing.sold_out_by}` : "Sold out before dates were recorded"}>
          Sold out · {when || "date not recorded"}
        </span>
        {canEdit && <Btn sm onClick={relist} disabled={busy}>{busy ? "…" : "Relist"}</Btn>}
      </>
    );
  }
  if (!canEdit) return null;

  const confirm = async () => {
    setBusy(true);
    try {
      const r = await markSoldOut(listing.property_id, day || today);
      setOpen(false);
      onDone({ status: "rented", sold_out_at: r?.sold_out_at ?? new Date().toISOString(), sold_out_by: r?.sold_out_by ?? "" });
      onToast(`${flatCode(listing.property_id)} marked sold out${day && day !== today ? ` on ${soldOutDate(`${day}T12:00:00+05:30`)}` : " today"}.`);
    } catch (e) {
      onToast(e.message || "Couldn't mark it sold out.", "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <span style={{ position: "relative" }}>
      <Btn sm onClick={() => { setDay(today); setOpen((o) => !o); }} title="Mark this listing sold out (let) — takes it off the site">
        Mark sold out
      </Btn>
      {open && (
        <>
          <span onClick={() => !busy && setOpen(false)} style={{ position: "fixed", inset: 0, zIndex: 40 }} />
          <span
            role="dialog"
            aria-label={`Mark ${flatCode(listing.property_id)} sold out`}
            className="crm-pop"
            style={{
              position: "absolute", top: "calc(100% + 4px)", right: 0, zIndex: 41, width: 230,
              background: C.bg, border: `1px solid ${C.line}`, borderRadius: 10, padding: 10,
              display: "flex", flexDirection: "column", gap: 8, boxShadow: "0 12px 30px rgba(4,33,29,0.14)",
            }}
          >
            <strong style={{ fontSize: 12.5 }}>Mark <FlatCode id={listing.property_id} /> sold out</strong>
            <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 11.5 }}>
              <span className="crm-mute">Sold out on</span>
              <input type="date" className="crm-input" value={day} min={yearAgo} max={today}
                onChange={(e) => setDay(e.target.value)} />
            </label>
            <span className="crm-mute" style={{ fontSize: 10.5, lineHeight: 1.4 }}>
              It comes off the site. Relist it any time — the sale stays on record.
            </span>
            <span style={{ display: "flex", gap: 6 }}>
              <Btn sm variant="primary" onClick={confirm} disabled={busy || !day}>{busy ? "Saving…" : "Mark sold out"}</Btn>
              <Btn sm onClick={() => setOpen(false)} disabled={busy}>Cancel</Btn>
            </span>
          </span>
        </>
      )}
    </span>
  );
}

function SocialShare({ listing }) {
  const { marketingChannels } = useCrm();
  const [openPlatform, setOpenPlatform] = useState("");

  if (listing.status !== "published") return null;
  const title = socialShareTitle(listing);

  const channelList = marketingChannels || [];
  const byPlatform = groupByPlatform(channelList);

  // Channels whose platform had to be guessed and couldn't be — they exist and
  // are tracked, but no menu claims them. Surfaced so a missing channel reads
  // as a missing channel rather than as one that was never created.
  const unplaced = channelList.filter((c) => c.platform_derived && c.platform === "other");
  const platforms = [
    ...PLATFORM_ORDER.filter((p) => byPlatform.has(p) || p === "facebook" || p === "reddit"),
    ...[...byPlatform.keys()].filter((p) => !PLATFORM_ORDER.includes(p)),
  ];

  return (
    <>
      {platforms.map((platform) => {
        const channels = byPlatform.get(platform) || [];
        const open = openPlatform === platform;

        // No channels for this platform yet: keep the original one-click share
        // rather than opening an empty menu.
        if (!channels.length) {
          const composer = SHARE_COMPOSERS[platform];
          if (!composer) return null;
          return (
            <a
              key={platform}
              className={`crm-btn crm-btn--sm ${PLATFORM_CLASS[platform] || ""}`}
              href={composer.build(listing.property_id, title, null)}
              target="_blank"
              rel="noopener noreferrer"
              style={{ textDecoration: "none" }}
              title={`Share ${flatCode(listing.property_id)} on ${PLATFORM_LABEL[platform] || platform}`}
            >
              {PLATFORM_LABEL[platform] || platform}
            </a>
          );
        }

        return (
          <span key={platform} style={{ position: "relative" }}>
            <button
              type="button"
              className={`crm-btn crm-btn--sm ${PLATFORM_CLASS[platform] || ""}`}
              onClick={() => setOpenPlatform(open ? "" : platform)}
              title={`Post ${flatCode(listing.property_id)} to a tracked ${PLATFORM_LABEL[platform] || platform} channel`}
            >
              {PLATFORM_LABEL[platform] || platform} ▾
            </button>

            {open && (
              <>
                {/* Click-away. Sits under the menu, over everything else, so a
                    second click anywhere closes it without each row needing a
                    document listener. */}
                <span
                  onClick={() => setOpenPlatform("")}
                  style={{ position: "fixed", inset: 0, zIndex: 40 }}
                />
                <span
                  className="crm-pop"
                  style={{
                    position: "absolute", top: "calc(100% + 4px)", right: 0, zIndex: 41,
                    // C.bg, not C.card — there is no C.card, and an undefined
                    // background renders transparent, which put this menu's text
                    // straight on top of the rows behind it.
                    background: C.bg, border: `1px solid ${C.line}`, borderRadius: 8,
                    padding: 6, minWidth: 210, maxWidth: 280,
                    display: "flex", flexDirection: "column", gap: 4,
                    boxShadow: "0 8px 24px rgba(0,0,0,0.18)",
                  }}
                >
                  {channels.map((c) => (
                    <ChannelRow
                      key={c.slug}
                      channel={c}
                      listing={listing}
                      title={title}
                      onPicked={() => setOpenPlatform("")}
                    />
                  ))}

                  {/* The platform column is what says "Rishav's group is posted
                      to Facebook"; without it that channel can only be guessed
                      at from its source and ends up unplaced. Name the missing
                      channels rather than the migration — an agent can act on
                      "Rishav's group is missing", not on a filename. */}
                  {unplaced.length > 0 && (
                    <span
                      className="crm-mute"
                      style={{
                        fontSize: 10.5, lineHeight: 1.4, padding: "4px 4px 2px",
                        borderTop: `1px solid ${C.lineSoft}`, marginTop: 2,
                      }}
                    >
                      Not placed yet: {unplaced.map((c) => c.label).join(", ")}
                    </span>
                  )}
                </span>
              </>
            )}
          </span>
        );
      })}
    </>
  );
}

/**
 * A row's less-used buttons, behind "More": a row with ten buttons wrapped to
 * three lines and pushed the table past the screen. Stays open while one of its
 * own popovers (sold out, building) is in use; closes on a tap outside.
 */
function MoreMenu({ children }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (ref.current && !ref.current.contains(e.target) && !e.target.closest?.(".crm-pop")) setOpen(false); };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);
  return (
    <span ref={ref} style={{ position: "relative", display: "inline-flex" }}>
      <Btn sm onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="true">More ▾</Btn>
      {open && (
        <span style={{ position: "absolute", right: 0, top: "calc(100% + 4px)", zIndex: 30, background: C.bg, border: `1px solid ${C.line}`,
          borderRadius: 10, boxShadow: "0 12px 30px rgba(16,34,30,.16)", padding: 8, display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 6, minWidth: 220 }}>
          {children}
        </span>
      )}
    </span>
  );
}

export default function CrmPropertiesPage() {
  const { inventory, requirements, clients, access, reload, setData, phone } = useCrm();
  const navigate = useNavigate();

  const canEdit = access.has(SCOPES.PROPERTIES_WRITE);

  const [q, setQ] = useState("");
  const [status, setStatus] = useState("published");
  /** Sold out only: "2026-10", "none" (undated) or "" for every month. */
  const [month, setMonth] = useState("");
  const [openId, setOpenId] = useState("");
  // The full property card, opened from a thumbnail. Rendered here rather than
  // sending the agent to a new tab: they are working down a list, and a tab
  // switch loses their place in it.
  const [previewId, setPreviewId] = useState("");
  /** Ticked values per column; an absent or empty set means "no filter". */
  const [filters, setFilters] = useState({});
  /**
   * property_id → internal row, for the POC button.
   *
   * Fetched here rather than per row: one request for the table beats one per
   * listing. Empty is the honest answer when the migration has not been run or
   * the caller is not staff — RLS returns no rows rather than an error, and a
   * POC button that simply is not there is the correct outcome either way.
   */
  const [internalMap, setInternalMap] = useState({});
  /** property_id → its brokers in order, from us to the owner; and the same as text for the search box. */
  const [chainMap, setChainMap] = useState({});
  const chainText = useMemo(() => Object.fromEntries(Object.entries(chainMap).map(([pid, c]) => [pid, chainSearchText(c)])), [chainMap]);
  /** property_id → the partner who added it and their sharing (partner app listings only). */
  const [partnerMap, setPartnerMap] = useState({});
  // Approved partners for the "Map to a partner" dropdown (editors only).
  const partnerOptions = usePartnerOptions(canEdit);
  const refreshPartner = (pid) => fetchPartnerListingMap([pid]).then((m) => setPartnerMap((cur) => {
    const next = { ...cur };
    if (m[pid]) next[pid] = m[pid]; else delete next[pid];
    return next;
  }), () => {});
  /** Ticked flats, for "Group into building". */
  const [picked, setPicked] = useState(() => new Set());
  const [buildings, setBuildings] = useState([]);
  const loadBuildings = () => fetchBuildingOptions().then(setBuildings, () => {});
  useEffect(() => { loadBuildings(); }, []);
  const [toast, setToast] = useState(null);
  const say = (message, tone = "ok") => { setToast({ message, tone }); setTimeout(() => setToast(null), 3200); };
  // This week's Steal Deals: any CRM user adds a live flat from its row (find_deals.sql).
  const steal = useWeekSteal(say);
  const buildingById = useMemo(() => new Map(buildings.map((b) => [b.id, b])), [buildings]);
  // One row changed — patched in place rather than refetching the whole CRM.
  const patchListing = (pid, patch) => setData((d) => (d
    ? { ...d, inventory: d.inventory.map((l) => (l.property_id === pid ? { ...l, ...patch } : l)) }
    : d));
  const togglePick = (pid) => setPicked((cur) => {
    const next = new Set(cur);
    if (next.has(pid)) next.delete(pid); else next.add(pid);
    return next;
  });

  useEffect(() => {
    const ids = inventory.map((l) => l.property_id);
    if (!ids.length) return;
    let cancelled = false;
    (async () => {
      const [map, partners, chains] = await Promise.all([fetchInternalMap(ids), fetchPartnerListingMap(ids), fetchChainMap().catch(() => ({}))]);
      if (!cancelled) { setInternalMap(map); setPartnerMap(partners); setChainMap(chains); }
    })();
    return () => { cancelled = true; };
  }, [inventory]);

  const clientByReq = useMemo(() => {
    const byId = new Map(clients.map((c) => [c.id, c]));
    return (req) => byId.get(req.client_id);
  }, [clients]);

  // What the search box and the status chips leave. The column tick-lists are
  // built from this, so they only ever offer values that can actually appear.
  const base = useMemo(() => {
    // Looking a listing up by its id ignores the status chip: an agent who
    // pasted a link wants that flat, and a rented or dormant one hidden behind
    // "published" would read as missing from the CRM altogether.
    const byId = Boolean(listingIdIn(q));
    const left = inventory.filter((l) => {
      if (status && !byId && l.status !== status) return false;
      if (status === "rented" && month && !byId && soldOutMonth(l) !== month) return false;
      return matchesSearch(l, q, chainText[l.property_id]);
    });
    // Sold out reads as a timeline: the latest sale first.
    return status === "rented" ? [...left].sort(bySoldOutDesc) : left;
  }, [inventory, q, status, month, chainText]);

  const months = useMemo(() => soldOutMonths(inventory), [inventory]);

  const options = useMemo(() => optionsFor(base), [base]);

  const anyFilter = useMemo(
    () => Object.values(filters).some((s) => s && s.size > 0),
    [filters],
  );

  // Any ticked value within a column, every ticked column at once — which is
  // how somebody reads them: "2 or 3 BHK, in HSR".
  const rows = useMemo(
    () => base.filter((l) => matchesFilters(l, filters)),
    [base, filters],
  );

  // mapInventoryToListing is what PropertyPage feeds the modal too, so the
  // card renders from the same shape in both places.
  const previewListing = useMemo(
    () => {
      const row = inventory.find((l) => l.property_id === previewId);
      return row ? mapInventoryToListing(row) : null;
    },
    [inventory, previewId],
  );

  const openListing = useMemo(() => inventory.find((l) => l.property_id === openId), [inventory, openId]);

  const matches = useMemo(
    () => (openListing ? matchListingToRequirements(openListing, requirements, { min: 40 }) : []),
    [openListing, requirements],
  );

  /**
   * A row's buttons: in the table's last column, and under each card on a phone.
   * The four used most stay on the row; the rest are behind More (one line a row).
   */
  const rowActions = (l) => (
    <div style={{ display: "flex", gap: 5, flexWrap: "wrap", alignItems: "center" }}>
      {l.status === "deleted" && <SoldOut listing={l} canEdit={canEdit} onToast={say} onDone={(patch) => patchListing(l.property_id, patch)} />}
      <StealDealButton listing={l} steal={steal} />
      <Btn sm onClick={() => { setOpenId(l.property_id); if (phone) document.querySelector(".crm-ph-main")?.scrollTo({ top: 0, behavior: "smooth" }); }}>Who fits</Btn>
      {canEdit && (
        <Link to={`/crm/properties/${l.property_id}/edit`}
              className="crm-btn crm-btn--sm" style={{ textDecoration: "none" }}>Edit</Link>
      )}
      <a className="crm-btn crm-btn--sm" href={propertyLink(l.property_id)}
         target="_blank" rel="noopener noreferrer" style={{ textDecoration: "none" }}>Open</a>
      <MoreMenu>
        {l.status !== "deleted" && <SoldOut listing={l} canEdit={canEdit} onToast={say} onDone={(patch) => patchListing(l.property_id, patch)} />}
        <PocMessage
          listing={l}
          internal={internalMap[l.property_id]}
          canEdit={canEdit}
        />
        <SocialShare listing={l} />
        {canEdit && (
          <CrmBuildingPicker listing={l} buildings={buildings} onToast={say}
            onDone={() => Promise.all([reload?.(), loadBuildings()])} />
        )}
      </MoreMenu>
    </div>
  );

  return (
    <div className="crm-stack" style={{ display: "flex", flex: 1, minHeight: 0 }}>
      <div className="crm-col" style={{ flex: 1 }}>
        <div className="crm-colhead crm-wrap">
          <span className="crm-label">Properties · {rows.length}</span>
          <div style={{ display: "flex", gap: 6 }}>
            <Link to="/crm/owner-qr?tab=buildings" className="crm-btn crm-btn--sm" style={{ textDecoration: "none" }}>
              Buildings · {buildings.length}
            </Link>
            {canEdit && (
              <Link to="/crm/properties/new" className="crm-btn crm-btn--primary crm-btn--sm" style={{ textDecoration: "none" }}>
                + Add property
              </Link>
            )}
          </div>
        </div>

        {/* Ticking flats groups them into a building or society — the editor then asks for its cover video and photos. */}
        {canEdit && picked.size > 0 && (
          <div style={{ padding: "8px 12px", display: "flex", gap: 7, alignItems: "center", flexWrap: "wrap", background: C.accentSoft, flex: "none" }}>
            <strong style={{ fontSize: 12.5 }}>{picked.size} flat{picked.size === 1 ? "" : "s"} ticked</strong>
            <Btn sm variant="primary" onClick={() => navigate(`/crm/buildings/new?flats=${[...picked].join(",")}`)}>Group into a new building</Btn>
            {buildings.length > 0 && (
              <select className="crm-input" style={{ width: 240 }} value="" aria-label="Add to an existing building"
                onChange={(e) => e.target.value && navigate(`/crm/buildings/${e.target.value}?flats=${[...picked].join(",")}`)}>
                <option value="">Add to an existing building…</option>
                {buildings.map((b) => <option key={b.id} value={b.id}>{b.name}{b.area ? ` · ${b.area}` : ""} ({b.flats})</option>)}
              </select>
            )}
            <Btn sm onClick={() => setPicked(new Set())}>Clear</Btn>
          </div>
        )}

        <div style={{ padding: "9px 12px", display: "flex", gap: 7, alignItems: "center", flexWrap: "wrap", flex: "none" }}>
          <input className="crm-input" style={{ maxWidth: 280 }} placeholder="Search id, area, title, owner…"
            value={q} onChange={(e) => setQ(e.target.value)} />
          {/* dormant is written by the Prop follow-up queue. Without a chip
              for it those listings would be reachable only under "All", which
              is where a flat goes to be forgotten a second time. */}
          {["published", "paused", "rented", "dormant", "deleted", ""].map((s) => (
            <Chip key={s || "all"} on={status === s} onClick={() => { setStatus(s); setMonth(""); }}>
              {s === "rented" ? "sold out" : s || "All"}
            </Chip>
          ))}
          {status === "rented" && (
            <select className="crm-input" style={{ width: 210 }} value={month} aria-label="Sold out in which month"
              onChange={(e) => setMonth(e.target.value)}>
              <option value="">Every month · {months.reduce((n, m) => n + m.count, 0)}</option>
              {months.map((m) => <option key={m.key} value={m.key}>{m.label} · {m.count}</option>)}
            </select>
          )}
        </div>

        <div className="crm-scroll" style={{ flex: 1 }}>
          {rows.length === 0 ? (
            <Empty>No listings match that.</Empty>
          ) : phone ? (
            /* A phone gets a card per flat: the same facts and buttons, no sideways table. */
            <div style={{ padding: "4px 12px 12px" }}>
              {rows.map((l) => (
                <div key={l.property_id} className="crm-ph-card" style={picked.has(l.property_id) ? { background: C.accentSoft } : undefined}>
                  <div style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
                    <PropertyThumbs listing={l} onOpen={() => setPreviewId(l.property_id)} />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <b style={{ fontSize: 14 }}>{[l.flat_type, l.area].filter(Boolean).join(" · ") || flatCode(l.property_id)}</b>
                      <div className="crm-ph-meta crm-num">{inr(l.rent)}{l.furnishing ? ` · ${l.furnishing}` : ""} · {shortDate(l.created_at)}</div>
                      <div className="crm-ph-meta">{l.poster_name || "—"}{l.phone ? ` · ${l.phone}` : ""}{l.source ? ` · ${l.source}` : ""}</div>
                      <BrokerChainButton chain={chainMap[l.property_id]} listing={l} style={{ padding: "4px 0", fontSize: 12.5 }} />
                      <ListingPartner propertyId={l.property_id} info={partnerMap[l.property_id]} partners={partnerOptions}
                        canEdit={canEdit} onChanged={refreshPartner} onToast={say} />
                      {l.building_id && (
                        <Link to={`/crm/buildings/${l.building_id}`} style={{ display: "block", fontSize: 11.5, color: C.gold, textDecoration: "none" }}>
                          {buildingById.get(l.building_id)?.kind === "society" ? "Society" : "Building"} · {buildingById.get(l.building_id)?.name || "…"}{l.unit_no ? ` · #${l.unit_no}` : ""}
                        </Link>
                      )}
                    </div>
                    {canEdit && (
                      <input type="checkbox" checked={picked.has(l.property_id)} onChange={() => togglePick(l.property_id)}
                        aria-label={`Tick ${flatCode(l.property_id)}`} style={{ width: 20, height: 20, flex: "none" }} />
                    )}
                  </div>
                  {rowActions(l)}
                </div>
              ))}
            </div>
          ) : (
            <table className="crm-table">
              <thead>
                <tr>
                  {canEdit && <th aria-label="Tick to group" />}
                  {COLUMNS.map((col) => <th key={col.key}>{col.label}</th>)}
                  <th />
                </tr>
                {/* A second header row rather than a panel above the table: a
                    filter belongs under the heading it filters, where the
                    column it applies to cannot be mistaken. */}
                <tr>
                  {canEdit && <th style={{ paddingTop: 0 }} />}
                  {COLUMNS.map((col) => (
                    <th key={col.key} style={{ paddingTop: 0, fontWeight: 400 }}>
                      <ColumnFilter
                        column={col}
                        values={options[col.key] || []}
                        picked={filters[col.key] || EMPTY}
                        onChange={(next) => setFilters((f) => ({ ...f, [col.key]: next }))}
                      />
                    </th>
                  ))}
                  <th style={{ paddingTop: 0 }}>
                    {anyFilter && <Btn sm onClick={() => setFilters({})}>Reset</Btn>}
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((l) => (
                  <tr key={l.property_id} style={picked.has(l.property_id) ? { background: C.accentSoft } : undefined}>
                    {canEdit && (
                      <td><input type="checkbox" checked={picked.has(l.property_id)} onChange={() => togglePick(l.property_id)}
                        aria-label={`Tick ${flatCode(l.property_id)}`} /></td>
                    )}
                    <td>
                      <PropertyThumbs listing={l} onOpen={() => setPreviewId(l.property_id)} />
                    </td>
                    <td>
                      {l.flat_type || "—"}{l.furnishing ? ` · ${l.furnishing}` : ""}
                      {l.building_id && (
                        <Link to={`/crm/buildings/${l.building_id}`} style={{ display: "block", fontSize: 10.5, color: C.gold, marginTop: 2, textDecoration: "none" }}
                          title="Open the building">
                          {buildingById.get(l.building_id)?.kind === "society" ? "Society" : "Building"} · {buildingById.get(l.building_id)?.name || "…"}{l.unit_no ? ` · #${l.unit_no}` : ""}
                        </Link>
                      )}
                    </td>
                    <td>{l.area || "—"}</td>
                    <td className="crm-num">{inr(l.rent)}</td>
                    <td className="crm-num" style={{ maxWidth: 260 }}>
                      {l.poster_name || "—"}{l.phone ? ` · ${l.phone}` : ""}
                      <BrokerChainButton chain={chainMap[l.property_id]} listing={l} />
                      <ListingPartner propertyId={l.property_id} info={partnerMap[l.property_id]} partners={partnerOptions}
                        canEdit={canEdit} onChanged={refreshPartner} onToast={say} small />
                    </td>
                    <td className="crm-mute">{l.source || "—"}</td>
                    <td className="crm-mute crm-num">{shortDate(l.created_at)}</td>
                    <td>
                      {rowActions(l)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {openListing && (
        <div className="crm-col crm-fill crm-first" style={{ width: 300, flex: "none" }}>
          <div className="crm-colhead">
            <span className="crm-label">Who fits · {matches.length}</span>
            <Btn sm onClick={() => setOpenId("")}>Close</Btn>
          </div>
          <div style={{ padding: "10px 12px", borderBottom: `1px solid ${C.lineSoft}`, flex: "none" }}>
            <div style={{ fontSize: 12.5, fontWeight: 600 }}>{openListing.title || openListing.flat_type}</div>
            <div className="crm-mute crm-num" style={{ fontSize: 11 }}>
              <FlatCode id={openListing.property_id} /> · {openListing.area} · {inr(openListing.rent)}
            </div>
          </div>
          <div className="crm-scroll" style={{ flex: 1 }}>
            {matches.length === 0 ? (
              <Empty>Nobody clears 40% on this one yet.</Empty>
            ) : (
              matches.map((m) => {
                const client = clientByReq(m.requirement);
                return (
                  <button key={m.requirement.client_id} type="button" className="crm-lead"
                    onClick={() => navigate(`/crm/clients?client=${m.requirement.client_id}`)}>
                    <span style={{ display: "flex", alignItems: "center", gap: 9 }}>
                      <ScoreRing score={m.score} size={34} />
                      <span style={{ minWidth: 0 }}>
                        <span style={{ display: "block", fontSize: 12.5, fontWeight: 600, color: C.text }}>
                          {client?.name || client?.email || "Client"}
                        </span>
                        <span className="crm-mute crm-num" style={{ fontSize: 11 }}>
                          {(m.requirement.localities ?? []).slice(0, 2).join(", ") || "—"}
                          {m.requirement.budget_max ? ` · ₹${Math.round(m.requirement.budget_max / 1000)}k` : ""}
                        </span>
                      </span>
                    </span>
                    <span style={{ display: "flex", flexWrap: "wrap", gap: 5, marginTop: 4 }}>
                      {m.reasons.slice(0, 2).map((r) => (
                        <span key={r} className="crm-chip crm-chip--on" style={{ pointerEvents: "none" }}>{r}</span>
                      ))}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}

      {previewListing && (
        /* The same card the public site shows, so an agent checking a flat
           sees exactly what a tenant sees. manageHistory={false}: the CRM
           owns nothing in the URL here, and the modal's own history entry
           would put a back press between the agent and their list. */
        <PropertyModal
          property={previewListing}
          onClose={() => setPreviewId("")}
          manageHistory={false}
        />
      )}
      <Toast {...(toast ?? {})} />
    </div>
  );
}
