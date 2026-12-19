/**
 * The half of a listing a tenant never sees.
 *
 * Where the flat came from and who to ring about it. Both are internal: the
 * data lives in inventory_private / crm_brokers, which anon holds no grant on
 * and which every policy gates behind is_crm_staff(). The panel says so on
 * screen, because a field that looks like the rest of the form will be filled
 * in as if it were — and "POC" is exactly the field someone would otherwise
 * paste a tenant-facing note into.
 */
import { C, Chip } from "./crmUi";
import { BrokerChainEditor } from "./BrokerChain";
import { PROPERTY_SOURCES } from "../../lib/crmPropertyInternal";
import { DEFAULT_VISIT_RULE, VISIT_MODES, buildTimes, datesForMode } from "../../lib/visitSchedule";

function Row({ title, hint, children }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 4, marginBottom: 10 }}>
      <span className="crm-label">{title}</span>
      {hint && (
        <span className="crm-mute" style={{ fontSize: 10.5, lineHeight: 1.45 }}>{hint}</span>
      )}
      {children}
    </div>
  );
}

/** The band that says everything inside it is ours. */
function InternalFrame({ children }) {
  return (
    <div style={{
      border: `1px solid ${C.line}`,
      borderLeft: `3px solid ${C.gold}`,
      borderRadius: 10,
      padding: "12px 14px",
      background: C.surfaceAlt,
    }}>
      <div style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 3 }}>
        <span className="crm-label" style={{ margin: 0 }}>Internal only</span>
        <span className="crm-chip" style={{ pointerEvents: "none", fontSize: 9.5, borderColor: C.gold, color: C.gold }}>
          never shown to tenants
        </span>
      </div>
      <p className="crm-mute" style={{ fontSize: 10.5, margin: "0 0 12px", lineHeight: 1.5 }}>
        Stored apart from the listing, in a table no signed-out visitor and no
        tenant account can read. Nothing here reaches the property card, a
        share link or the map.
      </p>
      {children}
    </div>
  );
}

/**
 * Where it came from, the brokers in between, and who to ring.
 *
 * `value` / `onChange` are the same shape as BLANK_INTERNAL, so the form owns
 * the state and this only edits it — the row is written alongside the listing,
 * after there is a property_id to key it on. `missing`: what it still needs
 * (missingSource); on an edit it is a reminder, never a block.
 */
export function InternalDetails({ value, onChange, actorEmail = "", availability = "ok", missing = [], isEdit = false }) {
  const isBroker = value.source === "broker";
  const set = (patch) => onChange({ ...value, ...patch });

  /** The point of contact follows Broker 1 until somebody types another person. */
  const setChain = (chain) => {
    const was = value.chain?.[0];
    const now = chain[0];
    const untouched = (!String(value.poc_name).trim() && !String(value.poc_phone).trim())
      || (was?.broker_id && String(value.poc_name).trim() === was.name && String(value.poc_phone).trim() === was.phone);
    set({ chain, ...(untouched && now?.broker_id ? { poc_name: now.name, poc_phone: now.phone } : {}) });
  };

  return (
    <InternalFrame>
      {/* Said before anyone types, not after they publish. The first version
          only reported this in a toast that the success screen then covered,
          so a failed save read as a good one. */}
      {(availability === "missing" || availability === "denied") && (
        <div role="alert" style={{
          margin: "0 0 12px", padding: "8px 10px", borderRadius: 8,
          border: `1px solid ${C.coral}`, background: "#FDF1EE", color: C.coral,
          fontSize: 11.5, lineHeight: 1.5, fontWeight: 600,
        }}>
          {availability === "missing"
            ? "Not saving yet: the internal details table doesn't exist. Run crm_property_internal.sql in Supabase — anything typed here until then is lost on publish."
            : "Not saving: this account can't write internal details. It needs CRM access with “Add and edit listings”."}
        </div>
      )}
      <Row title="Property via" hint="How this flat reached us — not the same thing as who the listing is posted as.">
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {PROPERTY_SOURCES.map((s) => (
            <Chip key={s.id} on={value.source === s.id} onClick={() => set({ source: s.id })}>
              {s.label}
            </Chip>
          ))}
        </div>
      </Row>

      {isEdit && missing.length > 0 && (
        <p role="status" style={{ margin: "0 0 10px", padding: "7px 10px", borderRadius: 8, border: `1px solid ${C.gold}`, color: C.gold, fontSize: 12, fontWeight: 600 }}>
          Still missing: {missing.join(", ")}. You can save without it.{!isBroker ? " If this flat came through a broker, pick Broker above." : ""}
        </p>
      )}

      {isBroker && (
        <Row title="Brokers" hint="Broker 1 is who sent us the flat. Add the next one only if Broker 1 got it from another broker, and so on up to the owner.">
          {value.chain === null
            ? <span className="crm-mute" style={{ fontSize: 12 }}>The saved brokers haven&rsquo;t loaded. Saving now leaves them as they are.</span>
            : <BrokerChainEditor chain={value.chain} onChange={setChain} required actorEmail={actorEmail}
                prefill={{ name: value.poc_name || "", phone: value.poc_phone || "" }} />}
        </Row>
      )}

      <Row title={isBroker ? "Point of contact" : `${value.source === "tenant" ? "Tenant" : "Owner"}'s contact *`} hint={isBroker ? "Filled from Broker 1. Change it if someone else opens the door. This is the number the Properties tab messages." : "Who we ring about this flat. This is the number the Properties tab messages."}>
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <input
            className="crm-input" placeholder={isBroker ? "POC name" : "Name *"} value={value.poc_name}
            onChange={(e) => set({ poc_name: e.target.value })}
          />
          <input
            className="crm-input" placeholder={isBroker ? "POC phone" : "Mobile *"} inputMode="tel" value={value.poc_phone}
            onChange={(e) => set({ poc_phone: e.target.value })}
          />
          <input
            className="crm-input" placeholder="POC email (optional)" value={value.poc_email}
            onChange={(e) => set({ poc_email: e.target.value })}
          />
          <textarea
            className="crm-input" rows={2} placeholder="Anything worth knowing before you call"
            value={value.poc_note}
            onChange={(e) => set({ poc_note: e.target.value })}
          />
        </div>
      </Row>
    </InternalFrame>
  );
}

/**
 * The visit window a new listing is published with.
 *
 * Only on the add form. Editing a listing gets the full PropertyVisitSlots
 * panel, which can layer several windows and shows what is already bookable —
 * this is the one question that has to be answered before there is a listing
 * to attach slots to, and it comes pre-answered.
 */
export function VisitWindow({ value, onChange }) {
  const times = buildTimes(value.fromT, value.toT);
  const dates = datesForMode(value.mode);
  const set = (patch) => onChange({ ...value, ...patch });
  const isDefault =
    value.mode === DEFAULT_VISIT_RULE.mode &&
    value.fromT === DEFAULT_VISIT_RULE.fromT &&
    value.toT === DEFAULT_VISIT_RULE.toT;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        {VISIT_MODES.map(([id, label]) => (
          <Chip key={id} on={value.mode === id} onClick={() => set({ mode: id })}>{label}</Chip>
        ))}
        <Chip on={value.mode === "none"} onClick={() => set({ mode: "none" })}>No times yet</Chip>
      </div>

      {value.mode !== "none" && (
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <label style={{ display: "flex", alignItems: "center", gap: 5 }}>
            <span className="crm-mute" style={{ fontSize: 11 }}>From</span>
            <input
              className="crm-input" type="time" style={{ width: 118 }}
              value={value.fromT} onChange={(e) => set({ fromT: e.target.value })}
            />
          </label>
          <label style={{ display: "flex", alignItems: "center", gap: 5 }}>
            <span className="crm-mute" style={{ fontSize: 11 }}>To</span>
            <input
              className="crm-input" type="time" style={{ width: 118 }}
              value={value.toT} onChange={(e) => set({ toT: e.target.value })}
            />
          </label>
          {!isDefault && (
            <Btn sm onClick={() => onChange({ ...DEFAULT_VISIT_RULE })}>Reset to 8am–8pm</Btn>
          )}
        </div>
      )}

      <span className="crm-mute" style={{ fontSize: 10.5, lineHeight: 1.5 }}>
        {value.mode === "none"
          ? "Published with nothing bookable — every visit on this flat will be arranged by hand."
          : times.length
            ? `${times.length} bookable time${times.length === 1 ? "" : "s"} a day across ${dates.length} day${dates.length === 1 ? "" : "s"}, rolling forward as the week moves.`
            : "Set an end time later than the start time."}
      </span>
    </div>
  );
}
