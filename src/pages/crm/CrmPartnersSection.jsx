/**
 * Brokers → MovEazy partners: who has signed up to the broker app, whether
 * they are let in, and who holds Premium.
 *
 * Auto-approve starts ticked, so an invited broker is in the moment they sign
 * in and give a number. Untick it and new sign-ups queue here as pending. Every
 * decision is made by partner_admin_* in partner_schema.sql, which checks the
 * partners.manage scope itself; the disabled buttons here are only courtesy.
 *
 * Premium is granted by hand until the payment gateway lands. It writes the
 * same entitlement row the gateway will, so switching over changes nothing here.
 *
 * "Prices, shares & landing pages" edits program_settings (CrmProgramSettings);
 * the Client share column overrides that default for one broker.
 */
import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from "react";
import { useCrm } from "./CrmShell";
import { logView } from "../../lib/inventoryHeads";
import CrmPartnerLeads, { LeadCountCell } from "./CrmPartnerLeads";
import { fetchCrmPartnerLeads } from "../../lib/partnerPool";
import { Btn, C, Chip, Empty, Toast, shortDate } from "./crmUi";
import CrmProgramSettings from "./CrmProgramSettings";
import CrmBrokerQr from "./CrmBrokerQr";
import CrmTrialPanel from "./CrmTrialPanel";
import { PremiumPayments, ReferralCommissions, ReferralPayouts } from "./CrmPremiumPayments";
import { ReferralClaims, ReferrerSelect } from "./CrmReferrals";
import { crmPartnerReferrers } from "../../lib/partnerPlans";
import { useLandingSettings } from "../../lib/landingSettings";
import { SCOPES } from "../../lib/adminScopes";
import { whatsappUrl } from "../../lib/crmSettings";
import { formatForDisplay } from "../../lib/mobile";
import { fetchSocietyPartnerIds, setSocietyPartner } from "../../lib/societyPartners";

const RequestInventorySheet = lazy(() => import("./RequestInventorySheet"));
import { fetchPartnerCities, useCityFilter } from "./crmCityFilter";
import CitySelect from "../../components/city/CitySelect";
import { CITY_NAMES, cityLabel } from "../../lib/cities";
import {
  adminGrantPremium, adminListPartners, crmPartnerSetCity, crmPartnerSetExtraCities, adminSetAutoApprove, adminSetClientShare, adminSetRating, adminSetReferralRate, adminSetStatus,
  fetchProgramSettings,
  friendlyError,
} from "../../lib/partners";

const STATUS_TONE = { pending: C.gold, approved: C.accent, suspended: C.coral };

/**
 * "+ cities": the other cities a partner also works in. They get those cities'
 * leads, flats and societies, and can post flats there; their Premium price is
 * the highest of their cities. Saved together, and logged (partner_city_log).
 */
function ExtraCities({ home, extra, disabled, onSave }) {
  const [open, setOpen] = useState(false);
  const [pick, setPick] = useState(extra);
  const others = CITY_NAMES.filter((c) => c !== home);
  const same = pick.length === extra.length && pick.every((c) => extra.includes(c));
  return (
    <div style={{ marginTop: 3, fontSize: 11 }}>
      {!open ? (
        <button type="button" disabled={disabled} onClick={() => { setPick(extra); setOpen(true); }}
          title="Other cities this partner also works in" style={{ background: "none", border: 0, padding: 0, color: C.accent, cursor: disabled ? "default" : "pointer", font: "inherit", textAlign: "left" }}>
          {extra.length ? `Also: ${extra.map(cityLabel).join(", ")}` : "+ extra cities"}
        </button>
      ) : (
        <div style={{ border: `1px solid ${C.line}`, borderRadius: 6, padding: 6, background: "#fff", minWidth: 150 }}>
          <div className="crm-mute" style={{ marginBottom: 4 }}>Also works in (besides {cityLabel(home)}):</div>
          {others.map((c) => (
            <label key={c} style={{ display: "flex", gap: 6, alignItems: "center", padding: "1px 0", cursor: "pointer" }}>
              <input type="checkbox" checked={pick.includes(c)} onChange={() => setPick((cur) => (cur.includes(c) ? cur.filter((x) => x !== c) : [...cur, c]))} />
              {cityLabel(c)}
            </label>
          ))}
          <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
            <Btn sm variant="primary" disabled={disabled || same} onClick={() => { setOpen(false); onSave(pick); }}>Save</Btn>
            <Btn sm onClick={() => setOpen(false)}>Cancel</Btn>
          </div>
        </div>
      )}
    </div>
  );
}

export default function CrmPartnersSection({ access }) {
  const canManage = access.has(SCOPES.PARTNERS_MANAGE);
  const [rows, setRows] = useState(null);
  const [settings, setSettings] = useState(null);
  const [filter, setFilter] = useState("");
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState("");
  const [toast, setToast] = useState(null);
  const [error, setError] = useState("");
  const [pricing, setPricing] = useState(false);
  const [qrFor, setQrFor] = useState(null);
  // "Ask for flats": an inventory request to this partner (city_inventory_head.sql).
  const [askFor, setAskFor] = useState(null);
  const crmCities = useCrm()?.cityState?.cities ?? [];
  // Each partner's MovEazy leads by status; one partner's list on demand.
  const [leadStats, setLeadStats] = useState({});
  const [leadsFor, setLeadsFor] = useState(null);
  const loaded = useLandingSettings();
  const [savedProgram, setSavedProgram] = useState(null);
  // Society partners: onboard societies from the partner app (society_partners.sql).
  const [societyIds, setSocietyIds] = useState(() => new Set());
  // user_id → { referrer_id, referrer_name, via } (partner_referral_mapping.sql).
  const [referrers, setReferrers] = useState({});
  const program = savedProgram || loaded;

  const showToast = useCallback((message, tone = "ok") => {
    setToast({ message, tone });
    setTimeout(() => setToast(null), 2600);
  }, []);

  const load = useCallback(async () => {
    try {
      const [list, s, ls, sp, refs] = await Promise.all([adminListPartners(), fetchProgramSettings(), fetchCrmPartnerLeads().catch(() => ({})),
        fetchSocietyPartnerIds().catch(() => new Set()), crmPartnerReferrers().catch(() => [])]);
      setRows(list);
      setReferrers(Object.fromEntries(refs.map((x) => [x.user_id, x])));
      setSocietyIds(sp);
      setSettings(s);
      setLeadStats(ls || {});
      setError("");
    } catch (e) {
      setRows([]);
      setError(friendlyError(e, "Could not load partners."));
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const act = async (key, fn, ok) => {
    setBusy(key);
    try {
      await fn();
      await load();
      showToast(ok);
    } catch (e) {
      showToast(friendlyError(e), "error");
    } finally {
      setBusy("");
    }
  };

  // The partners of the city the CRM is showing (multi_city.sql).
  const cf = useCityFilter();
  const cityRows = useMemo(() => (rows ?? []).filter((r) => cf.partner(r.user_id)), [rows, cf]);
  const counts = useMemo(() => {
    const c = { "": cityRows.length, pending: 0, approved: 0, suspended: 0, premium: 0, society: 0 };
    for (const r of cityRows) { c[r.status] += 1; if (r.premium_until) c.premium += 1; if (societyIds.has(r.user_id)) c.society += 1; }
    return c;
  }, [cityRows, societyIds]);

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return cityRows.filter((r) => {
      if (filter === "premium" ? !r.premium_until : filter === "society" ? !societyIds.has(r.user_id) : filter && r.status !== filter) return false;
      return !needle || [r.name, r.phone, r.email, r.agency].join(" ").toLowerCase().includes(needle);
    });
  }, [cityRows, filter, q, societyIds]);

  const partnerUrl = "https://partners.moveazy.co.in";

  return (
    <div style={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0 }}>
      <div style={{ padding: "12px", borderBottom: `1px solid ${C.line}`, background: C.surface, flex: "none", display: "grid", gap: 10 }}>
        <label style={{ display: "flex", gap: 10, alignItems: "flex-start", cursor: canManage ? "pointer" : "default" }}>
          <input
            type="checkbox"
            style={{ width: 16, height: 16, marginTop: 2 }}
            checked={settings?.auto_approve ?? true}
            disabled={!canManage || !settings || busy === "auto"}
            onChange={(e) => {
              const on = e.target.checked;
              act("auto", () => adminSetAutoApprove(on), on ? "New partners are approved automatically" : "New partners now wait for approval");
            }}
          />
          <span>
            <span style={{ fontWeight: 700, fontSize: 13 }}>Automatic approval</span>
            <span className="crm-mute" style={{ display: "block", fontSize: 11.5, lineHeight: 1.5 }}>
              Ticked: a broker is let in as soon as they sign in with Google and verify their mobile. Unticked: they
              see a pending screen until someone here approves them.
              {settings?.updated_by ? ` Last changed by ${settings.updated_by} on ${shortDate(settings.updated_at)}.` : ""}
              {!canManage && " You need the partners.manage permission to change this."}
            </span>
          </span>
        </label>
        <div>
          <Btn sm onClick={() => setPricing((o) => !o)}>{pricing ? "Hide" : "Prices, shares & landing pages"}</Btn>
          <span className="crm-mute" style={{ fontSize: 11.5, marginLeft: 8 }}>
            Premium {`₹${Number(program.premiumPrice).toLocaleString("en-IN")}`}/month · brokers keep {program.propertyShare}% on MovEazy
            properties, {program.clientShare}% on MovEazy clients
          </span>
        </div>
        {pricing && <CrmProgramSettings canManage={canManage} onToast={showToast} onSaved={setSavedProgram} />}
        <PremiumPayments canManage={canManage} onToast={showToast} onChanged={load} />
        <CrmTrialPanel canManage={canManage} onToast={showToast} onChanged={load} />
        <ReferralPayouts canManage={canManage} onToast={showToast} />
        <ReferralCommissions canManage={canManage} onToast={showToast} />
        <ReferralClaims canManage={canManage} onToast={showToast} onChanged={load} />
        <span className="crm-mute" style={{ fontSize: 11.5 }}>
          Partner app: <a href={partnerUrl} target="_blank" rel="noreferrer" style={{ color: C.accent }}>{partnerUrl.replace("https://", "")}</a>
          {" "}(also at moveazy.co.in/partners). Premium is granted by hand here until online payment is live.
        </span>
      </div>

      <div style={{ padding: "10px 12px", display: "flex", gap: 7, alignItems: "center", flexWrap: "wrap", flex: "none" }}>
        <input className="crm-input" style={{ maxWidth: 260 }} placeholder="Search name, phone, email…" value={q} onChange={(e) => setQ(e.target.value)} />
        {[["", "All"], ["pending", "Pending"], ["approved", "Approved"], ["suspended", "Suspended"], ["premium", "Premium"], ["society", "Society partners"]].map(([k, label]) => (
          <Chip key={k || "all"} on={filter === k} onClick={() => setFilter(k)}>{label} · {counts[k]}</Chip>
        ))}
        <Btn sm onClick={load}>Refresh</Btn>
      </div>

      <div className="crm-scroll" style={{ flex: 1 }}>
        {rows === null ? <Empty>Loading partners…</Empty> : error ? <Empty>{error}</Empty> : shown.length === 0 ? (
          <Empty>{rows.length ? "Nobody matches that." : "No broker has signed up to the partner app yet."}</Empty>
        ) : (
          <table className="crm-table">
            <thead>
              <tr>
                <th>Partner</th><th>Mobile</th><th>Status</th><th>Joined</th><th title="The partner who brought them in — earns lifetime commission on their MovEazy deals">Referred by</th><th>Listings</th><th title="MovEazy leads given to them (website, milestones, packs); how many they haven't called yet">Leads</th><th>Groups</th><th>Premium</th><th>Client share</th><th title="What this partner earns, % of the rent, on every MovEazy lead closed by partners they referred">Referral commission</th><th title="Shown on their To-Let poster and public page until 10 tenants have rated them">Rating</th><th />
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.user_id}>
                  <td>
                    <div style={{ fontWeight: 600 }}>{r.name || "—"}</div>
                    <div className="crm-mute" style={{ fontSize: 11 }}>{[r.agency, r.email].filter(Boolean).join(" · ")}</div>
                    {/* The city they work: their leads and flats are this city's. */}
                    <CitySelect className="crm-input" style={{ marginTop: 4, padding: "2px 6px", fontSize: 11, width: "auto" }}
                      value={cf.ofPartner(r.user_id)} disabled={!canManage || !!busy} label={`${r.name || "Partner"}'s city`}
                      onChange={(c) => window.confirm(`Move ${r.name || "this partner"} to ${c}? They'll get ${c}'s leads and flats from now on.`)
                        && act(r.user_id, async () => { await crmPartnerSetCity(r.user_id, c); await fetchPartnerCities({ fresh: true }); }, `${r.name || "Partner"} now works in ${c}`)} />
                    {/* Extra cities (partner_multi_city.sql): their leads, flats and societies there too, and posting there. */}
                    <ExtraCities home={cf.ofPartner(r.user_id)} extra={cf.citiesOfPartner(r.user_id).slice(1)} disabled={!canManage || !!busy}
                      onSave={(list) => act(r.user_id, async () => { await crmPartnerSetExtraCities(r.user_id, list); await fetchPartnerCities({ fresh: true }); },
                        list.length ? `${r.name || "Partner"} also works in ${list.map(cityLabel).join(", ")}` : `${r.name || "Partner"} works in ${cityLabel(cf.ofPartner(r.user_id))} only`)} />
                  </td>
                  <td className="crm-num">
                    {(() => {
                      const two = Boolean(r.alt_phone);
                      const primary = two && r.contact_primary === "alt" ? r.alt_phone : r.phone;
                      const secondary = two ? (r.contact_primary === "alt" ? r.phone : r.alt_phone) : "";
                      const wa = (n) => whatsappUrl(n, `Hi ${r.name?.split(" ")[0] || ""}, this is MovEazy about the partner app.`);
                      return primary ? (
                        <>
                          <a href={wa(primary)} target="_blank" rel="noreferrer" style={{ color: C.text }}
                            onClick={() => logView("whatsapp_partner", "partner", r.user_id, r.name || primary)}>{formatForDisplay(primary)}</a>
                          {two && <div className="crm-mute" style={{ fontSize: 10.5 }}>primary</div>}
                          {secondary && (
                            <div style={{ fontSize: 11.5 }}>
                              <a href={wa(secondary)} target="_blank" rel="noreferrer" style={{ color: C.textMute }}>{formatForDisplay(secondary)}</a>
                              <span className="crm-mute" style={{ fontSize: 10.5 }}> · secondary</span>
                            </div>
                          )}
                        </>
                      ) : "—";
                    })()}
                  </td>
                  <td>
                    <span style={{ color: STATUS_TONE[r.status], fontWeight: 700, textTransform: "capitalize" }}>{r.status}</span>
                    {r.approved_by === "auto" && <div className="crm-mute" style={{ fontSize: 10.5 }}>auto-approved</div>}
                  </td>
                  <td className="crm-mute crm-num">{shortDate(r.created_at)}</td>
                  <td>
                    <ReferrerSelect partner={r} current={referrers[r.user_id]} partners={rows} canManage={canManage}
                      onToast={showToast} onChanged={load} />
                  </td>
                  <td className="crm-num">{r.listing_count}</td>
                  <td className="crm-num"><LeadCountCell s={leadStats[r.user_id]} onOpen={() => { setLeadsFor(r); logView("view_partner", "partner", r.user_id, r.name || r.phone); }} /></td>
                  <td className="crm-num">{r.group_count}</td>
                  <td className="crm-num">
                    {r.premium_until ? `until ${shortDate(r.premium_until)}`
                      : r.trial_until ? <span style={{ color: C.gold, fontWeight: 600 }}>Trial · until {shortDate(r.trial_until)}</span>
                        : <span className="crm-mute">—</span>}
                  </td>
                  <td className="crm-num">
                    <button type="button" disabled={!canManage || !!busy}
                      title={canManage ? "Change this broker's share on MovEazy clients" : ""}
                      style={{ background: "none", border: 0, padding: 0, font: "inherit", color: C.text, cursor: canManage ? "pointer" : "default" }}
                      onClick={() => {
                        const v = window.prompt(`${r.name}'s share of the brokerage on MovEazy clients, in %.\nLeave empty to use the default (${program.clientShare}%).`,
                          r.client_share_pct ?? "");
                        if (v === null) return;
                        const pct = v.trim() === "" ? null : Number(v);
                        if (pct !== null && !(pct >= 0 && pct <= 100)) { showToast("Enter a share between 0 and 100", "error"); return; }
                        act(r.user_id, () => adminSetClientShare(r.user_id, pct), pct === null ? "Back to the default share" : `${r.name} keeps ${pct}% on MovEazy clients`);
                      }}>
                      {r.client_share_pct != null ? `${Number(r.client_share_pct)}%` : <span className="crm-mute">{program.clientShare}% (default)</span>}
                    </button>
                  </td>
                  <td className="crm-num">
                    <button type="button" disabled={!canManage || !!busy}
                      title={canManage ? "Change this partner's lifetime referral commission" : ""}
                      style={{ background: "none", border: 0, padding: 0, font: "inherit", color: C.text, cursor: canManage ? "pointer" : "default", textAlign: "left" }}
                      onClick={() => {
                        const ask = (label, cur, max, dflt) => {
                          const v = window.prompt(`${r.name}'s commission on ${label} deals by partners they referred, % of the month's rent (0–${max}).\nLeave empty for the default (${dflt}%: a third of MovEazy's share, at most 10%).`, cur ?? "");
                          if (v === null) return undefined;
                          if (v.trim() === "") return null;
                          const n = Number(v);
                          return n >= 0 && n <= max ? n : NaN;
                        };
                        const d = ask("direct", r.referral_direct_pct, 30, 10);
                        if (d === undefined) return;
                        const s = ask("shared", r.referral_shared_pct, 20, 6.67);
                        if (s === undefined) return;
                        if (Number.isNaN(d) || Number.isNaN(s)) { showToast("Direct is 0–30%, shared 0–20%", "error"); return; }
                        act(r.user_id, () => adminSetReferralRate(r.user_id, d, s), d === null && s === null ? "Back to the default commission" : `${r.name}'s referral commission saved`);
                      }}>
                      {r.referral_direct_pct != null || r.referral_shared_pct != null
                        ? `Direct ${r.referral_direct_pct ?? 10}% · Shared ${r.referral_shared_pct ?? 6.67}%`
                        : <span className="crm-mute">Direct 10% · Shared 6.67% (default)</span>}
                      {r.referred_count > 0 && <div className="crm-mute" style={{ fontSize: 10.5 }}>{r.referred_count} referred</div>}
                    </button>
                  </td>
                  <td className="crm-num">
                    <button type="button" disabled={!canManage || !!busy}
                      title={canManage ? "Change the rating on their poster and public page" : ""}
                      style={{ background: "none", border: 0, padding: 0, font: "inherit", color: C.text, cursor: canManage ? "pointer" : "default", textAlign: "left" }}
                      onClick={() => {
                        const v = window.prompt(`${r.name}'s rating, 1–5 (one decimal). Shown on their To-Let poster and public page until 10 tenants have rated them.`,
                          r.display_rating ?? "");
                        if (v === null || v.trim() === "") return;
                        const n = Number(v);
                        if (!(n >= 1 && n <= 5)) { showToast("Enter a rating between 1 and 5", "error"); return; }
                        act(r.user_id, () => adminSetRating(r.user_id, n), `${r.name} now shows ★ ${n.toFixed(1)}`);
                      }}>
                      {r.display_rating != null ? `★ ${Number(r.display_rating).toFixed(1)}` : "—"}
                      <div className="crm-mute" style={{ fontSize: 10.5 }}>
                        {Number(r.tenant_ratings) >= 10
                          ? `Showing tenants' ★ ${Number(r.tenant_rating).toFixed(1)} (${r.tenant_ratings})`
                          : `${Number(r.tenant_ratings) || 0}/10 tenant ratings`}
                      </div>
                    </button>
                  </td>
                  <td>
                    <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                      {r.status === "approved" && canManage && <Btn sm variant="primary" onClick={() => setAskFor(r)}>Ask for flats</Btn>}
                      {r.status === "approved" && <Btn sm onClick={() => setQrFor(r)}>QR</Btn>}
                      {r.status === "approved" && (
                        <Btn sm variant={societyIds.has(r.user_id) ? "primary" : undefined} disabled={!canManage || !!busy}
                          title="Society partners onboard gated societies from the partner app, and get every tenant who asks for a flat in them"
                          onClick={() => {
                            const on = !societyIds.has(r.user_id);
                            if (!on && !window.confirm(`Take ${r.name} off society partners? The societies they onboarded stay theirs.`)) return;
                            act(r.user_id, () => setSocietyPartner(r.user_id, on), on ? `${r.name} is a society partner` : `${r.name} is no longer a society partner`);
                          }}>
                          {societyIds.has(r.user_id) ? "Society partner ✓" : "Make society partner"}
                        </Btn>
                      )}
                      {r.status !== "approved" && (
                        <Btn sm variant="primary" disabled={!canManage || !!busy}
                          onClick={() => act(r.user_id, () => adminSetStatus(r.user_id, "approved"), `${r.name} approved`)}>
                          {r.status === "suspended" ? "Reinstate" : "Approve"}
                        </Btn>
                      )}
                      {r.status !== "suspended" && (
                        <Btn sm disabled={!canManage || !!busy}
                          onClick={() => window.confirm(`Suspend ${r.name}? They lose access to the partner app immediately.`)
                            && act(r.user_id, () => adminSetStatus(r.user_id, "suspended"), `${r.name} suspended`)}>
                          Suspend
                        </Btn>
                      )}
                      <Btn sm disabled={!canManage || !!busy}
                        onClick={() => act(r.user_id, () => adminGrantPremium(r.user_id, 1), `Premium +1 month for ${r.name}`)}>
                        {r.premium_until ? "+1 month" : "Give Premium"}
                      </Btn>
                      {r.premium_until && (
                        <Btn sm disabled={!canManage || !!busy}
                          onClick={() => window.confirm(`End ${r.name}'s Premium now?`)
                            && act(r.user_id, () => adminGrantPremium(r.user_id, 0), "Premium ended")}>
                          End Premium
                        </Btn>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {qrFor && <CrmBrokerQr partner={qrFor} onClose={() => setQrFor(null)} onToast={showToast} />}
      {leadsFor && <CrmPartnerLeads partner={leadsFor} onClose={() => setLeadsFor(null)} />}
      {askFor && (
        <Suspense fallback={null}>
          <RequestInventorySheet partnerId={askFor.user_id} need={{ city: cf.ofPartner(askFor.user_id) }}
            cities={crmCities.filter((c) => cf.citiesOfPartner(askFor.user_id).includes(c))}
            onClose={() => setAskFor(null)} onSent={() => showToast(`Request sent to ${askFor.name || "the partner"}`)} />
        </Suspense>
      )}
      <Toast {...(toast ?? {})} />
    </div>
  );
}
