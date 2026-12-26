/**
 * The right pane: which flats fit this client, ranked, re-ranked the moment the
 * requirement beside it changes.
 *
 * The scoring is lib/inventoryMatch.js — the same engine the public site uses,
 * so a score here means what it means everywhere else. This pane only exposes
 * it and puts three actions next to each result.
 *
 * Never listed: anything this client turned down (their own dislike, an agent's
 * "Dislike", a rejected row), a flat with fewer bedrooms than they asked for,
 * or one more than 20% over their budget (lib/curation.js). Open shows the flat
 * here (PropertyQuickView), and Open and Sold out work while picking a set too.
 */
import FlatCode from "../../components/FlatCode";
import { flatCode } from "../../lib/flatCodes";
import { useMemo, useState } from "react";
import { matchRequirementToListings } from "../../lib/inventoryMatch";
import {
  buildTemplateVars, generateShareToken, renderTemplate, whatsappUrl,
} from "../../lib/crmSettings";
import { logActivity, recordClientReaction, upsertShortlist } from "../../lib/crmClients";
import { CURATED_STATUS_LABEL, createCuratedShare } from "../../lib/curatedShares";
import { SCOPES } from "../../lib/adminScopes";
import { filterMatches, turnedDown } from "../../lib/curation";
import PropertyQuickView, { QuickSoldOut } from "./PropertyQuickView";
import { Btn, C, Chip, Empty, ScoreRing, inr, relTime } from "./crmUi";
import { goContact } from "../../lib/numberLock";

/** How the client's own answer reads, and in what colour. */
const ANSWER_PILL = {
  liked: { label: CURATED_STATUS_LABEL.liked, color: C.accent },
  disliked: { label: CURATED_STATUS_LABEL.disliked, color: C.coral },
  okay: { label: CURATED_STATUS_LABEL.okay, color: C.textDim },
  visit_scheduled: { label: CURATED_STATUS_LABEL.visit_scheduled, color: C.accent },
  visited: { label: CURATED_STATUS_LABEL.visited, color: C.accent },
};

const REACTIONS = [
  { id: "like", label: "Like", color: C.accent },
  { id: "okay", label: "Okay", color: C.textDim },
  { id: "dislike", label: "Dislike", color: C.coral },
];

/** First usable photo — a listing may have a cover set, images only, or neither. */
function coverOf(listing) {
  return listing?.cover_image_url || (listing?.images ?? [])[0] || "";
}

function MatchCard({
  match, shortlist, canWrite, onSend, onShortlist, onReact, busy, selecting, checked, onToggle, onOpen, onPatch, onToast,
}) {
  const { listing, score, reasons, blockers } = match;
  const sent = shortlist?.shared_at;
  const cover = coverOf(listing);
  const clientAnswer = ANSWER_PILL[shortlist?.status];

  return (
    <div
      onClick={selecting ? () => onToggle(listing.property_id) : undefined}
      style={{
        display: "flex", gap: 10, padding: "11px 12px",
        borderBottom: `1px solid ${C.lineSoft}`,
        cursor: selecting ? "pointer" : "default",
        background: selecting && checked ? C.accentSoft : "transparent",
      }}
    >
      {selecting && (
        <input
          type="checkbox"
          checked={checked}
          onChange={() => onToggle(listing.property_id)}
          onClick={(e) => e.stopPropagation()}
          aria-label={`Select ${listing.flat_type || "home"} in ${listing.area || ""}`}
          style={{ flex: "none", marginTop: 14, width: 16, height: 16, accentColor: C.accent }}
        />
      )}
      <div style={{ flex: "none", display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
        <ScoreRing score={score} />
        {/* Five near-identical "Room in Preoccupied flat · Bellandur" rows are
            impossible to tell apart by text; the photo is what an agent recognises. */}
        <div
          style={{
            width: 42, height: 42, borderRadius: 7, overflow: "hidden", flex: "none",
            background: C.surfaceAlt, border: `1px solid ${C.line}`,
            display: "grid", placeItems: "center",
          }}
        >
          {cover ? (
            <img
              src={cover}
              alt=""
              loading="lazy"
              style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
              onError={(e) => { e.currentTarget.style.display = "none"; }}
            />
          ) : (
            <span className="crm-mute" style={{ fontSize: 8, letterSpacing: ".06em" }}>NO PIC</span>
          )}
        </div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 5, minWidth: 0, flex: 1 }}>
        <span style={{ fontSize: 12.5, fontWeight: 600, color: C.text }}>
          {listing.flat_type || "Home"} · {listing.area || "—"}
        </span>
        <span className="crm-mute crm-num" style={{ fontSize: 11 }}>
          {inr(listing.rent)} · <FlatCode id={listing.property_id} /> · {listing.furnishing || "—"}
        </span>

        <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
          {reasons.slice(0, 3).map((r) => (
            <span key={r} className="crm-chip crm-chip--on" style={{ pointerEvents: "none" }}>{r}</span>
          ))}
          {blockers.map((b) => (
            <span key={b} className="crm-chip crm-chip--bad" style={{ pointerEvents: "none" }}>{b}</span>
          ))}
        </div>

        <div style={{ display: "flex", gap: 5, marginTop: 2, flexWrap: "wrap" }}>
          {canWrite && !selecting && (
            <>
              <Btn sm variant={sent ? undefined : "wa"} disabled={busy} onClick={() => onSend(match)}>
                {sent ? `Sent ${relTime(shortlist.shared_at)}` : "Send"}
              </Btn>
              <Btn sm disabled={busy} onClick={() => onShortlist(match)}>
                {shortlist ? "Shortlisted" : "Shortlist"}
              </Btn>
            </>
          )}
          {/* Both work while picking a set, without ticking the card. */}
          <Btn sm onClick={(e) => { e.stopPropagation(); onOpen(listing); }}>Open</Btn>
          <QuickSoldOut listing={listing} canEdit={canWrite} onPatch={onPatch} onToast={onToast} stop />
        </div>

        {sent && (
          <span
            className="crm-num"
            style={{ fontSize: 10.5, color: shortlist.open_count > 0 ? C.accent : C.textMute }}
          >
            {shortlist.open_count > 0
              ? `Opened ${shortlist.open_count}× · last ${relTime(shortlist.last_opened_at)}`
              : "Not opened yet"}
          </span>
        )}

        {/* What the client themselves did, on the link we sent — a swipe or a
            booking, not something an agent typed in. Shown apart from the
            "Replied:" row below, which is the agent's own record of a phone
            call, so the two can never be mistaken for each other. */}
        {clientAnswer && (
          <span
            style={{
              alignSelf: "flex-start", display: "inline-flex", alignItems: "center", gap: 5,
              fontSize: 10.5, fontWeight: 700, padding: "3px 8px", borderRadius: 999,
              background: `${clientAnswer.color}18`, color: clientAnswer.color,
              border: `1px solid ${clientAnswer.color}44`,
            }}
          >
            {clientAnswer.label}
            {shortlist?.reacted_at ? ` · ${relTime(shortlist.reacted_at)}` : ""}
          </span>
        )}

        {canWrite && sent && !selecting && (
          <div style={{ display: "flex", gap: 5, alignItems: "center", marginTop: 2, flexWrap: "wrap" }}>
            <span className="crm-mute" style={{ fontSize: 10 }}>Replied:</span>
            {REACTIONS.map((r) => {
              const on =
                (r.id === "like" && shortlist?.status === "liked") ||
                (r.id === "okay" && shortlist?.status === "okay") ||
                (r.id === "dislike" && shortlist?.status === "disliked");
              return (
                <Btn key={r.id} sm disabled={busy} onClick={() => onReact(match, r.id)}
                  style={on ? { borderColor: r.color, color: r.color, background: `${r.color}18` } : undefined}>
                  {r.label}
                </Btn>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

export default function MatchesPane({
  client, requirement, inventory, shortlists, settings, access, actorEmail, agentName,
  onShortlistsChanged, onToast, inferredBasis = "", reactions = [], onCurate = null, onPatchListing = () => {},
  wide = false,
}) {
  const [preview, setPreview] = useState(null);
  const [availableOnly, setAvailableOnly] = useState(true);
  const [busy, setBusy] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState(() => new Set());

  const togglePicked = (propertyId) =>
    setPicked((cur) => {
      const next = new Set(cur);
      if (next.has(propertyId)) next.delete(propertyId);
      else next.add(propertyId);
      return next;
    });

  const cancelSelecting = () => { setSelecting(false); setPicked(new Set()); };

  const canWrite = access.has(SCOPES.CLIENTS_WRITE);
  const minScore = requirement?.min_score ?? 60;

  const pool = useMemo(
    () => (availableOnly ? inventory.filter((l) => l.status === "published") : inventory),
    [inventory, availableOnly],
  );

  const down = useMemo(() => turnedDown(client.id, shortlists, reactions), [client.id, shortlists, reactions]);
  const matches = useMemo(
    () => filterMatches(matchRequirementToListings(requirement, pool, { min: minScore }), requirement, down),
    [requirement, pool, minScore, down],
  );

  const byProperty = useMemo(() => {
    const m = new Map();
    for (const s of shortlists) if (s.client_id === client.id) m.set(s.property_id, s);
    return m;
  }, [shortlists, client.id]);

  const sendTemplate = useMemo(() => {
    const list = settings?.templates ?? [];
    return list.find((t) => t.id === "send_property") ?? list[0];
  }, [settings]);

  const handleSend = async (match) => {
    if (!client.phone) return onToast("No phone number on this client", "error");
    // Reuse the token if this property was shared before, so a re-send keeps
    // counting against the same row instead of orphaning the earlier opens.
    const existing = byProperty.get(match.listing.property_id);
    const shareToken = existing?.share_token || generateShareToken();

    const vars = buildTemplateVars({ client, requirement, agentName, property: match.listing, shareToken });
    const url = whatsappUrl(client.phone, renderTemplate(sendTemplate?.body ?? "", vars));
    window.open(url, "_blank", "noopener");

    setBusy(true);
    try {
      await upsertShortlist(client.id, match.listing.property_id, {
        status: "shared",
        score_at_share: match.score,
        shared_by: actorEmail,
        shared_at: new Date().toISOString(),
        share_token: shareToken,
      });
      await logActivity(client.id, {
        type: "whatsapp",
        body: `Sent ${flatCode(match.listing.property_id)} (${match.score}% match)`,
        meta: { property_id: match.listing.property_id, score: match.score },
        actorEmail,
      });
      await onShortlistsChanged();
    } catch (e) {
      onToast(e?.message || "Sent, but could not log it", "error");
    } finally {
      setBusy(false);
    }
  };

  const handleShortlist = async (match) => {
    setBusy(true);
    try {
      await upsertShortlist(client.id, match.listing.property_id, {
        status: "shortlisted",
        score_at_share: match.score,
      });
      await onShortlistsChanged();
    } catch (e) {
      onToast(e?.message || "Could not shortlist", "error");
    } finally {
      setBusy(false);
    }
  };

  /** What the client said on WhatsApp, typed in by the agent — the browser can
   *  never read their reply itself, so this is the capture point. */
  const handleReact = async (match, reaction) => {
    setBusy(true);
    try {
      await recordClientReaction(client, match.listing.property_id, reaction, { actorEmail });
      await onShortlistsChanged();
      onToast(`Recorded "${reaction}"`);
    } catch (e) {
      onToast(e?.message || "Could not record the reply", "error");
    } finally {
      setBusy(false);
    }
  };

  /**
   * Send a set the agent chose, as one curated link.
   *
   * This used to paste one tracked link per property into the message: twenty
   * three properties meant twenty three links, which is a message nobody opens
   * and a set the recipient can't feel the shape of. Now the set itself is the
   * thing we send — they swipe it like the first five homes they saw, and every
   * swipe comes back onto these rows, so "did not like" is something this pane
   * shows rather than something an agent has to ring up and ask about.
   *
   * The row is written before the message is opened. A share the client can
   * reach but the CRM has no record of would record their swipes against
   * nothing, so the link must not exist until the batch does.
   */
  const handleSendSelected = async () => {
    if (!client.phone) return onToast("No phone number on this client", "error");
    const top = matches.filter((m) => picked.has(m.listing.property_id));
    if (top.length < 2) return onToast("Pick at least two properties", "error");

    // Opened empty, now, in the click's own task. A browser only trusts a
    // window.open that happens there, and the batch has to be written before
    // the link exists — so by the time we have a URL, a popup blocker would
    // already have swallowed the tab.
    const waTab = window.open("about:blank", "_blank");
    if (waTab) waTab.opener = null;

    setBusy(true);
    try {
      const share = await createCuratedShare({
        clientId: client.id,
        propertyIds: top.map((m) => m.listing.property_id),
        sharedBy: actorEmail,
        agentName,
      });

      const template = (settings?.templates ?? []).find((t) => t.id === "share_curated")
        ?? (settings?.templates ?? []).find((t) => t.id === "share_matches");
      const vars = buildTemplateVars({
        client, requirement, agentName, matches: top, curatedLink: share.link,
      });
      const waUrl = whatsappUrl(client.phone, renderTemplate(template?.body ?? "", vars));
      if (waTab) goContact(waUrl, waTab);
      else window.open(waUrl, "_blank", "noopener");

      for (const m of top) {
        await upsertShortlist(client.id, m.listing.property_id, {
          status: "shared", score_at_share: m.score, shared_by: actorEmail,
          shared_at: new Date().toISOString(),
          curated_share_id: share.id,
        });
      }
      await logActivity(client.id, {
        type: "whatsapp",
        body: `Shared a curated shortlist of ${top.length} properties`,
        meta: { property_ids: top.map((m) => m.listing.property_id), curated_share_id: share.id },
        actorEmail,
      });
      await onShortlistsChanged();
      cancelSelecting();
      onToast(`Sent ${top.length} homes as one link`);
    } catch (e) {
      // Nothing was sent, so don't leave a blank tab sitting there looking like
      // a message that failed to open.
      waTab?.close();
      onToast(e?.message || "Could not create that shortlist link", "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="crm-col" style={wide ? { flex: 1, minWidth: 0 } : { width: 300, flex: "none" }}>
      <div className="crm-colhead">
        <span className="crm-label">
          {selecting ? `Selected · ${picked.size}` : `Matches · ${matches.length}`}
        </span>
        {canWrite && matches.length > 0 && (
          selecting ? (
            <div style={{ display: "flex", gap: 6 }}>
              <Btn
                sm
                variant="wa"
                onClick={handleSendSelected}
                disabled={busy || picked.size < 2}
                title={picked.size < 2 ? "Pick at least two" : `Send these ${picked.size} as one link`}
              >
                Send {picked.size || ""}
              </Btn>
              <Btn sm onClick={cancelSelecting}>Cancel</Btn>
            </div>
          ) : (
            <div style={{ display: "flex", gap: 6 }}>
              {onCurate && <Btn sm variant="primary" onClick={onCurate}>Curate list</Btn>}
              <Btn sm onClick={() => setSelecting(true)}>Send shortlist</Btn>
            </div>
          )
        )}
      </div>

      {/* No stated requirement, so these are ranked against what the flats
          they opened imply. Said here so the list isn't read as their brief. */}
      {inferredBasis && (
        <div style={{
          margin: "8px 12px 0", padding: "6px 9px", borderRadius: 8, fontSize: 11, lineHeight: 1.45,
          border: `1px solid ${C.gold}55`, background: `${C.gold}10`, color: C.gold, flex: "none",
        }}>
          Nothing stated yet — matching on the flat they opened ({inferredBasis}).
        </div>
      )}
      <div style={{ padding: "8px 12px", display: "flex", gap: 6, flexWrap: "wrap", flex: "none" }}>
        <span className="crm-chip" style={{ pointerEvents: "none" }}>≥ {minScore}%</span>
        <Chip on={availableOnly} onClick={() => setAvailableOnly((v) => !v)}>Available now</Chip>
      </div>

      {selecting && (
        <p
          className="crm-mute"
          style={{ fontSize: 11, margin: 0, padding: "0 12px 8px", lineHeight: 1.45 }}
        >
          {picked.size < 2
            ? "Tap the properties to include — at least two."
            : `${picked.size} selected. They go as one link they can swipe through — every like, skip and visit lands back here.`}
        </p>
      )}

      <div className="crm-scroll" style={{ flex: 1 }}>
        {matches.length === 0 ? (
          <Empty>
            Nothing clears {minScore}%. Loosen the score in the requirement, widen the localities, or mark
            them “More inventory required” so new listings ping you.
          </Empty>
        ) : (
          matches.map((m) => (
            <MatchCard
              key={m.listing.property_id}
              match={m}
              shortlist={byProperty.get(m.listing.property_id)}
              canWrite={canWrite}
              busy={busy}
              onSend={handleSend}
              onShortlist={handleShortlist}
              onReact={handleReact}
              selecting={selecting}
              checked={picked.has(m.listing.property_id)}
              onToggle={togglePicked}
              onOpen={setPreview}
              onPatch={onPatchListing}
              onToast={onToast}
            />
          ))
        )}
      </div>
      {preview && (
        <PropertyQuickView
          listing={inventory.find((l) => l.property_id === preview.property_id) || preview}
          note={ANSWER_PILL[byProperty.get(preview.property_id)?.status]?.label || ""}
          canEdit={canWrite} onPatch={onPatchListing} onToast={onToast} onClose={() => setPreview(null)}
        />
      )}
    </div>
  );
}
