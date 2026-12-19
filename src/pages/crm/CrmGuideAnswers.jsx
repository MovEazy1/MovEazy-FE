/**
 * Client record → "Rental guide answers": what the person told the rental
 * guide (what matters to them, who's moving, their offices and rides, flat
 * and budget, the areas it suggested) and their weightage as it stands —
 * with how their likes and dislikes have moved it since (rental_guide_areas.sql).
 * Nothing shows for someone who never used the guide and hasn't reacted to a flat.
 */
import FlatCode from "../../components/FlatCode";
import { useEffect, useState } from "react";
import { C, relTime } from "./crmUi";
import { fetchCrmGuideProfile } from "../../lib/guide/guideApi";
import { FACTORS, LEVELS, factorLabel } from "../../lib/guide/factors";
import { GROUPS, MODE_LABELS, inr, timeLabel } from "../../lib/guide/plan";

const SOURCE = { deal: "Deals page", shortlist: "Curated list / reply", app: "App", visit: "Visit feedback" };

export default function ClientGuideAnswers({ clientId }) {
  const [g, setG] = useState(undefined);
  const [all, setAll] = useState(false);
  useEffect(() => {
    let live = true;
    setG(undefined);
    fetchCrmGuideProfile(clientId).then((r) => live && setG(r || null), () => live && setG(null));
    return () => { live = false; };
  }, [clientId]);
  if (!g) return null;

  const w = g.weights || {};
  const pre = g.preset || {};
  const levels = g.levels || {};
  const plan = g.plan || {};
  const sorted = FACTORS.map((f) => f.key).filter((k) => (w[k] || 0) > 0).sort((a, b) => w[b] - w[a]);
  const shown = all ? sorted : sorted.slice(0, 8);
  const musts = FACTORS.filter((f) => levels[f.key] === 3).map((f) => f.label);
  const history = (g.history || []).slice(0, 8);

  return (
    <div className="crm-card" style={{ display: "grid", gap: 10 }}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 8, flexWrap: "wrap" }}>
        <span className="crm-label">Rental guide answers</span>
        <span className="crm-mute" style={{ fontSize: 11.5 }}>
          {g.source === "learned" ? "Not filled in the guide — learnt from their likes" : "From the rental guide"} · updated {relTime(g.updated_at)}
          {g.learned > 0 ? ` · learnt from ${g.learned} like${g.learned === 1 ? "" : "s"}/dislike${g.learned === 1 ? "" : "s"}` : ""}
        </span>
      </div>

      {musts.length > 0 && <p style={{ margin: 0, fontSize: 12.5 }}><b>Must-haves:</b> {musts.join(", ")}</p>}

      <div style={{ display: "grid", gap: 4 }}>
        <span className="crm-mute" style={{ fontSize: 11.5 }}>Weightage now (what they said → now) — used when ranking flats for them</span>
        {shown.map((k) => (
          <div key={k} style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.4fr) minmax(40px, 1fr) 72px", gap: 8, alignItems: "center", fontSize: 12.5 }}>
            <span>{factorLabel(k)}{levels[k] !== undefined ? <span style={{ color: C.textMute }}> · {LEVELS[levels[k]]?.label}</span> : null}</span>
            <span style={{ height: 7, borderRadius: 99, background: C.lineSoft, overflow: "hidden" }}><i style={{ display: "block", height: "100%", width: `${w[k]}%`, background: C.accent }} /></span>
            <b style={{ textAlign: "right" }}>{pre[k] !== undefined && pre[k] !== w[k] ? <span style={{ color: C.textMute, fontWeight: 500 }}>{pre[k]}% → </span> : null}{w[k]}%</b>
          </div>
        ))}
        {sorted.length > 8 && <button type="button" style={{ justifySelf: "start", fontSize: 12, border: 0, background: "none", padding: 0, color: C.accent, fontWeight: 700, cursor: "pointer" }} onClick={() => setAll((v) => !v)}>{all ? "Show fewer" : `Show all ${sorted.length}`}</button>}
      </div>

      {(plan.people?.length > 0 || plan.bhk || plan.budget) && (
        <div style={{ display: "grid", gap: 3, fontSize: 12.5 }}>
          <span className="crm-mute" style={{ fontSize: 11.5 }}>
            {GROUPS.find((x) => x.id === plan.group)?.label || "Moving"}{plan.bhk ? ` · ${plan.bhk}` : ""}{plan.budget ? ` · up to ${inr(plan.budget)}` : ""}
          </span>
          {(plan.people || []).map((p, i) => (
            <span key={i}>
              <b>{p.label}</b>: {p.office || "office not set"} · {MODE_LABELS[p.mode] || p.mode} · in {timeLabel(p.reachBy)} / out {timeLabel(p.leaveAt)} · max {p.limit} min
            </span>
          ))}
        </div>
      )}

      {g.results?.length > 0 && (
        <p style={{ margin: 0, fontSize: 12.5 }}>
          <b>Areas the guide suggested:</b>{" "}
          {g.results.map((r) => `${r.label}${r.score != null ? ` (${r.score}%)` : ""}`).join(", ")}
        </p>
      )}

      {history.length > 0 && (
        <div style={{ display: "grid", gap: 3 }}>
          <span className="crm-mute" style={{ fontSize: 11.5 }}>How it changed</span>
          {history.map((h, i) => (
            <span key={i} style={{ fontSize: 12 }}>
              <span style={{ color: C.textMute }}>{relTime(h.at)} · </span>
              {h.kind === "learned"
                ? <>{h.reaction === "like" ? "Liked" : "Disliked"} <FlatCode id={h.property_id} />{h.reasons?.length ? ` (${h.reasons.join(", ")})` : ""} · {SOURCE[h.source] || h.source}: {Object.entries(h.changed || {}).slice(0, 4).map(([k, [a, b]]) => `${factorLabel(k)} ${a}→${b}`).join(", ")}</>
                : h.kind === "preset" ? "Answered what matters in the guide" : "Edited their weightage"}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
