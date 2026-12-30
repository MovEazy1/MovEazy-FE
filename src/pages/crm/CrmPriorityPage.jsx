/**
 * CRM → Priority closures, as a sheet: one row per client.
 *
 *   top      search and the buttons (Hot picks, Suggested, Today), then the
 *            filters: Fresh (nobody has reached them yet), the week they came
 *            in, status, flat type, budget (25k+…), location, whose, follow-up, Closed.
 *   rows     Name · WhatsApp / Call · Number (only for the people named in
 *            sheet_numbers.sql; everyone else never gets it) · Came in · Location ·
 *            Office · Budget · Flat type · Move-in · Properties · Visit ·
 *            Assigned to · Remark · the team's own columns · Status · Next
 *            follow-up · Today, Yesterday, … one column per day.
 *   cells    click (or just type) to edit; Enter or clicking away saves.
 *   flats    Properties opens the hot picks of their BHK; tick a few and
 *            WhatsApp opens with them numbered and one link. The row moves to
 *            Flats shared and the next follow-up to tomorrow by itself.
 *   hello    the WhatsApp button on a New client moves them to Talked, with the
 *            next follow-up tomorrow.
 *
 * A calling executive sees only the clients assigned to them (the database
 * sends no others). Rules: lib/prioritySheet.js; data: crm_priority_sheet.sql.
 */
import CodeText from "../../components/CodeText";
import { Suspense, lazy, memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowDown, ArrowUp, ArrowUpDown, BarChart3, ChevronDown, Flame, MessageCircle, MoreHorizontal, Phone, Plus, Send, UserPlus, X } from "lucide-react";
import { useCrm } from "./CrmShell";
import { Btn, C, Chip, Empty, Toast, shortDate } from "./crmUi";
import { BrokerTag } from "./BrokerMark";
import { MarkClosedSheet } from "./MarkClosed";
import { SendDealsButtons } from "./CrmDealsPage";
import { needFromClient } from "./requestNeed";
import { DayHistory, FilterMenu, HotPicksPanel, Panel, Popover, PropertiesPicker, Suggested, Today } from "./PrioritySheetParts";
import { SHEET_CSS } from "./prioritySheetCss";
import { CALLING_EXEC, SCOPES } from "../../lib/adminScopes";
import { logActivity } from "../../lib/crmClients";
import { generateShareToken, whatsappUrl } from "../../lib/crmSettings";
import { curatedLink } from "../../lib/curatedShares";
import { effectiveFacts, groupInterestByClient, inferRequirement } from "../../lib/crmPropertyInterest";
import { summariseClients } from "../../lib/crmLeadBuckets";
import { scoreMatch } from "../../lib/inventoryMatch";
import { telLink } from "../../lib/partners";
import { useAreas } from "../../lib/areas";
import { addToPriority, fetchPriority, followUp, lastSignal, removeFromPriority } from "../../lib/crmPriority";
import { fetchVisitBookings } from "../../lib/crmVisits";
import { fetchAdVisits } from "../../lib/visitAds";
import { whenLabel } from "../../lib/followUps";
import { goContact } from "../../lib/numberLock";
import {
  BUDGETS, CAME_IN, NO_FILTERS, SHEET_STATUSES, addClient, anyFilter, assignClients, budgetText, byBudget, dayColumns, dayText, daysSince, fetchColumns,
  fetchDayRows, fetchExtraCells, fetchHotPicks, fetchNumbers, fetchPeople, flatsMessage, groupDays, helloMessage, isDone, parseAreas, parseBudget,
  parseFlatTypes, passes, saveCells, saveColumn, saveExtraCell, saveStatus, sendFlats, setHotPick, sheetStatus, statusOf, topBudget, weekBucket,
  weekLabel, weekOf,
} from "../../lib/prioritySheet";

const RequestInventorySheet = lazy(() => import("./RequestInventorySheet"));

const ts = (d) => (d ? new Date(d).getTime() || 0 : 0);
const pad = (n) => String(n).padStart(2, "0");
const localDate = (v) => { const d = new Date(v); return Number.isNaN(d.getTime()) ? "" : `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const localDateTime = (v) => { const d = new Date(v); return Number.isNaN(d.getTime()) ? "" : `${localDate(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const shortName = (email) => String(email || "").split("@")[0];
const EMPTY = new Map();
const NONE = [];
const PAGE = 100;
const DAYS = 14;
const DUE = [["overdue", "Overdue"], ["today", "Due today"], ["later", "Later"]];
const SORTS = [["new", "Newest first"], ["due", "Follow-up due first"], ["old", "Oldest first"], ["high", "Highest budget first"], ["low", "Lowest budget first"]];

export default function CrmPriorityPage() {
  const crm = useCrm();
  const { clients, requirements, inventory, shortlists, touches, ownAnswers, interest, priority, access, user, phone, setData, patchClient } = crm;
  const exec = access.role === CALLING_EXEC;
  const lead = !exec && access.has(SCOPES.CLIENTS_WRITE);
  const canWork = exec || lead;
  const me = access.email;
  const agent = user?.name || shortName(me) || "MovEazy";
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 5 * 60 * 1000); return () => clearInterval(t); }, []);

  const [filters, setFilters] = useState(NO_FILTERS);
  const [closed, setClosed] = useState(false);
  const [sort, setSort] = useState("new");
  const [limit, setLimit] = useState(PAGE);
  const [ticked, setTicked] = useState(() => new Set());
  const [picks, setPicks] = useState({});        // client id → flats ticked, in order
  const [pop, setPop] = useState(null);          // { kind, id?, rect, … } the open popover
  const [panel, setPanel] = useState("");        // hot | suggested | today
  const [closing, setClosing] = useState(null);  // a client being closed by us
  const [askFor, setAskFor] = useState(null);
  const [toast, setToast] = useState(null);
  const toastTimer = useRef(0);
  const say = useCallback((message, tone = "ok") => {
    clearTimeout(toastTimer.current);
    setToast({ message, tone });
    toastTimer.current = setTimeout(() => setToast(null), tone === "error" ? 5000 : 2600);
  }, []);
  const fail = useCallback((e, what) => say(e?.message || what, "error"), [say]);

  /* ── The sheet's own data, after the rows are on screen ─────────────────── */
  const [hot, setHot] = useState(() => new Set());
  const [columns, setColumns] = useState(NONE);
  const [extra, setExtra] = useState({});        // `${client}:${column}` → text
  const [people, setPeople] = useState(NONE);
  const [numbers, setNumbers] = useState(null);  // client id → full number, for the people named to see them
  const [visits, setVisits] = useState({ users: EMPTY, clients: EMPTY });
  const [dayCount, setDayCount] = useState(DAYS);
  const [dayRows, setDayRows] = useState(null);
  useEffect(() => {
    let live = true;
    const get = (p, set) => p.then((r) => { if (live) set(r); }, (e) => console.warn(`[sheet] ${e?.message}`));
    get(fetchHotPicks(), (r) => setHot(new Set(r.map((x) => x.property_id))));
    get(fetchColumns(), setColumns);
    get(fetchExtraCells(), (r) => setExtra(Object.fromEntries(r.map((x) => [`${x.client_id}:${x.column_id}`, x.value]))));
    if (lead) get(fetchPeople(), setPeople);
    // The next visit booked on the site, per client (an ad page's carries the client, the rest their account).
    get(Promise.all([fetchVisitBookings({ sinceDays: 1 }), fetchAdVisits(1)]), ([own, ads]) => {
      const next = (rows, key) => {
        const m = new Map();
        for (const b of rows) {
          if (!b[key] || !b.slot_at || ts(b.slot_at) < Date.now() - 3 * 36e5 || /cancel/i.test(b.status || "")) continue;
          if (!m.has(b[key]) || ts(b.slot_at) < ts(m.get(b[key]))) m.set(b[key], b.slot_at);
        }
        return m;
      };
      setVisits({ users: next(own, "user_id"), clients: next(ads, "client_id") });
    });
    return () => { live = false; };
  }, [lead]);
  useEffect(() => {
    let live = true;
    fetchDayRows(daysSince(dayCount)).then((r) => live && setDayRows(r), (e) => { if (live) { setDayRows((cur) => cur ?? []); fail(e, "Couldn't load the day columns"); } });
    return () => { live = false; };
  }, [dayCount, fail]);
  const days = useMemo(() => dayColumns(dayCount, now), [dayCount, now]);
  const byDay = useMemo(() => groupDays(dayRows ?? []), [dayRows]);

  /* ── Rows ────────────────────────────────────────────────────────────────── */
  const reqBy = useMemo(() => new Map(requirements.map((r) => [r.client_id, r])), [requirements]);
  const ownBy = useMemo(() => new Map(ownAnswers.map((o) => [o.user_id, o])), [ownAnswers]);
  const invById = useMemo(() => new Map(inventory.map((l) => [l.property_id, l])), [inventory]);
  const interestBy = useMemo(() => groupInterestByClient(interest), [interest]);
  const sentBy = useMemo(() => {
    const m = new Map();
    for (const s of shortlists) {
      if (!s.shared_at) continue;
      if (!m.has(s.client_id)) m.set(s.client_id, new Map());
      m.get(s.client_id).set(s.property_id, ts(s.shared_at));
    }
    return m;
  }, [shortlists]);
  const members = useMemo(() => {
    const on = new Set(priority.filter((p) => ts(p.active_from) <= now).map((p) => p.client_id));
    return clients.filter((c) => on.has(c.id) && c.lead_type !== "dormant");
  }, [priority, clients, now]);
  // Asked again when somebody joins the sheet, so a new row has its number too.
  const onSheet = members.length;
  const noNumbers = useRef(false);
  useEffect(() => {
    if (!onSheet || noNumbers.current) return undefined;
    let live = true;
    fetchNumbers().then((r) => { if (!r) noNumbers.current = true; if (live) setNumbers(r); }, (e) => console.warn(`[sheet] ${e?.message}`));
    return () => { live = false; };
  }, [onSheet]);
  const contact = useMemo(() => summariseClients(members, { activities: touches, shortlists }), [members, touches, shortlists]);

  const rows = useMemo(() => members.map((c) => {
    const own = c.user_id ? ownBy.get(c.user_id) : null;
    const req = reqBy.get(c.id) ?? null;
    const facts = effectiveFacts(req, own, inferRequirement(interestBy.get(c.id) ?? NONE, invById));
    const lastContactAt = contact.get(c.id)?.lastContactAt || 0;
    const fu = followUp(c, lastContactAt, now);
    return {
      c, facts, req, phone: numbers?.[c.id] || "",
      areas: facts.localities.value, types: facts.flat_types.value, budget: topBudget(facts.budget),
      need: { ...(req ?? {}), localities: facts.localities.value, flat_types: facts.flat_types.value, budget_min: facts.budget.min, budget_max: facts.budget.max },
      office: c.sheet_office || own?.office?.label || own?.office?.display || "",
      moveIn: req?.move_in || own?.notes?.moveInDate || "",
      visitAt: c.sheet_visit_at || visits.clients.get(c.id) || (c.user_id && visits.users.get(c.user_id)) || null,
      fresh: !lastContactAt && !c.last_outcome,
      week: weekOf(c.created_at, now), came: weekBucket(c.created_at, now),
      status: sheetStatus(c), done: isDone(c),
      who: String(c.assigned_to || "").toLowerCase(),
      due: fu.overdue ? "overdue" : fu.due ? "today" : "later", dueWhy: fu.why,
      sent: sentBy.get(c.id) ?? EMPTY,
    };
  }), [members, ownBy, reqBy, interestBy, invById, contact, now, visits, sentBy, numbers]);

  const base = useMemo(() => rows.filter((r) => r.done === closed), [rows, closed]);
  const shown = useMemo(() => {
    const list = base.filter((r) => passes(r, filters));
    const came = (a, b) => ts(b.c.created_at) - ts(a.c.created_at);
    if (sort === "old") return list.sort((a, b) => came(b, a));
    if (sort === "high" || sort === "low") { const by = byBudget(sort === "low"); return list.sort((a, b) => by(a, b) || came(a, b)); }
    if (sort === "due") {
      const rank = { overdue: 0, today: 1, later: 2 };
      return list.sort((a, b) => rank[a.due] - rank[b.due] || (ts(a.c.next_follow_up_at) || 9e15) - (ts(b.c.next_follow_up_at) || 9e15) || came(a, b));
    }
    return list.sort(came);
  }, [base, filters, sort]);
  const page = shown.slice(0, limit);
  const rowById = useMemo(() => new Map(rows.map((r) => [r.c.id, r])), [rows]);

  const options = useMemo(() => {
    const tally = (of) => {
      const m = new Map();
      for (const r of base) for (const v of of(r)) m.set(v, (m.get(v) ?? 0) + 1);
      return m;
    };
    const byCount = (m, label) => [...m].sort((a, b) => b[1] - a[1]).map(([id, n]) => [id, id === "none" ? "Not set" : label ? label(id) : id, n]);
    const status = tally((r) => [r.status]), due = tally((r) => [r.due]), came = tally((r) => [r.came]);
    return {
      status: SHEET_STATUSES.filter((s) => Boolean(s.done) === closed).map((s) => [s.id, s.label, status.get(s.id) ?? 0]),
      types: byCount(tally((r) => (r.types.length ? r.types : ["none"]))).sort((a, b) => a[1].localeCompare(b[1])),
      areas: byCount(tally((r) => (r.areas.length ? r.areas : ["none"]))),
      who: byCount(tally((r) => [r.who || "none"]), shortName).map(([id, l, n]) => [id, id === "none" ? "Nobody" : l, n]),
      budget: [...BUDGETS.map(([id, l]) => [id, l, base.filter((r) => r.budget >= Number(id)).length]), ["none", "Not set", base.filter((r) => !r.budget).length]],
      due: DUE.map(([id, l]) => [id, l, due.get(id) ?? 0]),
      came, fresh: base.filter((r) => r.fresh).length,
    };
  }, [base, closed]);

  const filter = (p) => { setFilters((f) => ({ ...f, ...p })); setLimit(PAGE); };
  const flip = (key, id) => filter({ [key]: filters[key].includes(id) ? filters[key].filter((x) => x !== id) : [...filters[key], id] });

  /* ── Saving ──────────────────────────────────────────────────────────────── */
  const refreshDays = useCallback(async (id) => {
    try {
      const fresh = await fetchDayRows(daysSince(dayCount), id);
      setDayRows((cur) => [...fresh, ...(cur ?? []).filter((a) => a.client_id !== id)]);
    } catch { /* the cell catches up on the next load */ }
  }, [dayCount]);
  const touched = useCallback((id, type) => setData((d) => ({
    ...d, touches: [{ client_id: id, actor_email: me, type, created_at: new Date().toISOString() }, ...(d.touches ?? [])],
  })), [setData, me]);
  const putRequirement = useCallback((r) => r && setData((d) => ({ ...d, requirements: [...(d.requirements ?? []).filter((x) => x.client_id !== r.client_id), r] })), [setData]);

  /** → true when saved; the cell keeps its text otherwise. */
  const save = useCallback(async (id, p) => {
    try {
      const r = await saveCells(id, p);
      patchClient(r.client);
      putRequirement(r.requirement);
      if ("remark" in p || "visit_at" in p) refreshDays(id);
      return true;
    } catch (e) { fail(e, "Couldn't save"); return false; }
  }, [patchClient, putRequirement, refreshDays, fail]);

  const changeStatus = useCallback(async (r, status) => {
    if (status === r.status) return;
    if (status === "closed") { setClosing(r.c); return; }
    try {
      const c = await saveStatus(r.c.id, status);
      patchClient(c);
      if (status !== "new") touched(r.c.id, "status");
      refreshDays(r.c.id);
      if (statusOf(status).done && !r.done) say(`${c.name || "Client"} moved to Closed`);
    } catch (e) { fail(e, "Couldn't change the status"); }
  }, [patchClient, touched, refreshDays, say, fail]);

  const assign = useCallback(async (ids, to) => {
    try {
      const done = new Map((await assignClients(ids, to)).map((x) => [x.id, x.assigned_to]));
      setData((d) => ({ ...d, clients: d.clients.map((c) => (done.has(c.id) ? { ...c, assigned_to: done.get(c.id) } : c)) }));
      setTicked(new Set());
      say(to === "split" ? `${done.size} split between the executives` : `${done.size} ${to ? `given to ${shortName(to)}` : "with nobody now"}`);
    } catch (e) { fail(e, "Couldn't assign"); }
  }, [setData, say, fail]);

  const saveExtra = useCallback(async (clientId, columnId, value) => {
    try {
      await saveExtraCell(clientId, columnId, value);
      setExtra((x) => ({ ...x, [`${clientId}:${columnId}`]: value.trim() }));
      return true;
    } catch (e) { fail(e, "Couldn't save"); return false; }
  }, [fail]);

  const toggleHot = useCallback(async (propertyId, on) => {
    const put = (v) => setHot((h) => { const n = new Set(h); if (v) n.add(propertyId); else n.delete(propertyId); return n; });
    put(on);
    try { await setHotPick(propertyId, on); } catch (e) { put(!on); fail(e, "Couldn't change the hot pick"); }
  }, [fail]);

  /* ── WhatsApp and calls ──────────────────────────────────────────────────── */
  const sending = useRef(new Set());
  const send = useCallback(async (r, ids) => {
    const flats = ids.map((id) => invById.get(id)).filter(Boolean);
    if (!flats.length || sending.current.has(r.c.id)) return;
    if (!whatsappUrl(r.c.phone, "")) { say("No phone number on this client", "error"); return; }
    sending.current.add(r.c.id);
    // Opened now, in the tap itself, or a popup blocker swallows it later.
    const tab = window.open("about:blank", "_blank");
    if (tab) tab.opener = null;
    try {
      const token = generateShareToken();
      const res = await sendFlats(r.c.id, flats.map((l) => ({ id: l.property_id, score: scoreMatch(l, r.need).score })), token, agent);
      const url = whatsappUrl(r.phone || r.c.phone, flatsMessage({ name: r.c.name, flats, link: curatedLink(token) }));
      if (tab) goContact(url, tab); else window.open(url, "_blank", "noopener");
      patchClient(res.client);
      setData((d) => {
        const went = new Set(ids);
        const had = new Map((d.shortlists ?? []).filter((s) => s.client_id === r.c.id).map((s) => [s.property_id, s]));
        return {
          ...d,
          shortlists: [
            ...flats.map((l) => ({ status: "shared", created_at: res.sent_at, ...had.get(l.property_id), client_id: r.c.id, property_id: l.property_id, shared_at: res.sent_at, shared_by: me, curated_share_id: res.share_id })),
            ...(d.shortlists ?? []).filter((s) => s.client_id !== r.c.id || !went.has(s.property_id)),
          ],
        };
      });
      touched(r.c.id, "whatsapp");
      setPicks((p) => { const n = { ...p }; delete n[r.c.id]; return n; });
      setPop(null);
      refreshDays(r.c.id);
      say(`${flats.length} flat${flats.length === 1 ? "" : "s"} ready in WhatsApp · next follow-up tomorrow`);
    } catch (e) {
      tab?.close();
      fail(e, "Couldn't send the flats");
    } finally {
      sending.current.delete(r.c.id);
    }
  }, [invById, agent, me, patchClient, setData, touched, refreshDays, say, fail]);

  /** A New client's first WhatsApp: Talked, and the next follow-up tomorrow at 10. */
  const firstHello = useCallback(async (id) => {
    const next = new Date();
    next.setDate(next.getDate() + 1);
    next.setHours(10, 0, 0, 0);
    try {
      patchClient(await saveStatus(id, "talked"));
      patchClient((await saveCells(id, { next_at: next.toISOString() })).client);
      say("Moved to Talked · next follow-up tomorrow");
    } catch (e) { fail(e, "Couldn't move them to Talked"); }
  }, [patchClient, say, fail]);

  const reach = useCallback((r, type) => {
    if (!r.c.phone) { say("No phone number on this client", "error"); return; }
    if (type === "call") goContact(telLink(r.phone || r.c.phone));
    else window.open(whatsappUrl(r.phone || r.c.phone, helloMessage({ name: r.c.name, agent, areas: r.areas, fresh: r.fresh })), "_blank", "noopener");
    if (!canWork) return;
    const logged = logActivity(r.c.id, { type, body: type === "call" ? "Called · Priority closures" : "Opened WhatsApp · Priority closures", actorEmail: me })
      .then(() => touched(r.c.id, type), (e) => fail(e, "Couldn't log it"));
    const moved = type === "whatsapp" && r.status === "new" ? firstHello(r.c.id) : null;
    Promise.all([logged, moved]).then(() => refreshDays(r.c.id));
  }, [agent, canWork, me, touched, firstHello, refreshDays, say, fail]);

  /* ── On and off the sheet ────────────────────────────────────────────────── */
  const reloadPriority = async () => { const p = await fetchPriority(); setData((d) => ({ ...d, priority: p })); };
  const addMany = async (ids) => {
    try { const n = await addToPriority(ids); await reloadPriority(); say(`${n} added to the sheet`); } catch (e) { fail(e, "Couldn't add"); }
  };
  const remove = async (r) => {
    if (!window.confirm(`Take ${r.c.name || "this client"} off the sheet? They stay in Clients.`)) return;
    try { await removeFromPriority(r.c.id); await reloadPriority(); setPop(null); say("Taken off the sheet"); } catch (e) { fail(e, "Couldn't remove"); }
  };
  const addNew = async (p) => {
    try {
      const r = await addClient(p);
      setData((d) => ({
        ...d,
        clients: [r.client, ...(d.clients ?? []).filter((c) => c.id !== r.client.id)],
        priority: [...(d.priority ?? []).filter((x) => x.client_id !== r.client.id), { client_id: r.client.id, active_from: new Date(Date.now() - 1000).toISOString() }],
      }));
      putRequirement(r.requirement);
      setNow(Date.now());
      say(r.existed ? `${r.client.name || "That client"} was already in the CRM. Their row is on the sheet.` : `${r.client.name || "Client"} added`);
      return true;
    } catch (e) { fail(e, "Couldn't add"); return false; }
  };
  const changeColumn = async (p) => {
    try { setColumns(await saveColumn(p)); setPop(null); } catch (e) { fail(e, "Couldn't change the column"); }
  };

  const open = useCallback((kind, id, el) => setPop({ kind, id, rect: el.getBoundingClientRect() }), []);
  const openDay = useCallback((id, day, el) => setPop({ kind: "day", id, day, rect: el.getBoundingClientRect() }), []);
  const tick = useCallback((id) => setTicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; }), []);
  const togglePick = useCallback((id, propertyId) => setPicks((p) => {
    const cur = p[id] ?? NONE;
    return { ...p, [id]: cur.includes(propertyId) ? cur.filter((x) => x !== propertyId) : [...cur, propertyId] };
  }), []);

  const { names: areaNames } = useAreas();
  const popRow = pop?.id ? rowById.get(pop.id) : null;
  const width = 1682 + (numbers ? 128 : 0) + (lead ? 130 : 0) + columns.length * 130 + (lead ? 44 : 0) + days.length * 112 + 110;
  const tickedShown = shown.filter((r) => ticked.has(r.c.id)).length;
  const allTicked = page.length > 0 && page.every((r) => ticked.has(r.c.id));

  return (
    <div className="crm-wide ps-root">
      <style>{SHEET_CSS}</style>
      <datalist id="ps-areas">{areaNames.map((a) => <option key={a} value={a} />)}</datalist>

      <div className="ps-bar">
        <b className="ps-title" style={{ fontSize: 15 }}>Priority closures</b>
        <span className="crm-mute crm-num">{anyFilter(filters) ? `${shown.length} of ${base.length}` : base.length}</span>
        <input className="crm-input ps-search" type="search" placeholder="Search name, number, area, remark" value={filters.q} onChange={(e) => filter({ q: e.target.value })} />
        <select className="crm-input" style={{ width: 165 }} aria-label="Order" value={sort} onChange={(e) => setSort(e.target.value)}>
          {SORTS.map(([id, l]) => <option key={id} value={id}>{l}</option>)}
        </select>
        <span style={{ flex: 1 }} />
        <Btn className="crm-btn ps-hot" onClick={() => setPanel("hot")}><Flame size={14} color={C.coral} /> Hot picks · {inventory.filter((l) => hot.has(l.property_id) && l.status === "published").length}</Btn>
        {lead && <Btn onClick={() => setPanel("suggested")}><UserPlus size={14} /> Suggested</Btn>}
        <Btn onClick={() => setPanel("today")}><BarChart3 size={14} /> Today</Btn>
      </div>

      <div className="ps-bar ps-filters">
        <Chip on={filters.fresh} onClick={() => filter({ fresh: !filters.fresh })} title="Nobody from the team has reached them yet">Fresh · {options.fresh}</Chip>
        {CAME_IN.map(([id, l]) => (
          <Chip key={id} on={filters.came.includes(id)} onClick={() => flip("came", id)} title={id === "older" ? "Came in more than 4 weeks ago" : `Came in during week ${id}, counting back from today`}>
            {l} · {options.came.get(id) ?? 0}
          </Chip>
        ))}
        <span className="ps-sep" />
        {[["status", "Status"], ["types", "Flat type"], ["budget", "Budget"], ["areas", "Location"], ...(lead ? [["who", "Assigned to"]] : []), ["due", "Follow-up"]].map(([key, l]) => (
          <FilterMenu key={key} label={l} options={options[key]} value={filters[key]} one={key === "budget"}
            onFlip={(id) => (key === "budget" ? filter({ budget: [id] }) : flip(key, id))} onClear={() => filter({ [key]: [] })} phone={phone} />
        ))}
        <span className="ps-sep" />
        <Chip on={closed} onClick={() => { setClosed((v) => !v); filter({ status: [] }); setTicked(new Set()); }} title="Closed, not interested and found elsewhere">
          Closed · {rows.filter((r) => r.done).length}
        </Chip>
        {anyFilter(filters) && <Btn sm onClick={() => { setFilters(NO_FILTERS); setLimit(PAGE); }}><X size={12} /> Clear filters</Btn>}
      </div>

      {tickedShown > 0 && (
        <div className="ps-bar ps-bulk">
          <b>{tickedShown} ticked</b>
          <select className="crm-input" style={{ width: 200 }} value="" aria-label="Assign the ticked clients"
            onChange={(e) => e.target.value && assign(shown.filter((r) => ticked.has(r.c.id)).map((r) => r.c.id), e.target.value === "nobody" ? "" : e.target.value)}>
            <option value="">Assign them to…</option>
            {people.some((p) => p.exec) && <option value="split">Split equally between executives</option>}
            {people.map((p) => <option key={p.email} value={p.email}>{shortName(p.email)}{p.exec ? "" : " (team)"}</option>)}
            <option value="nobody">Nobody</option>
          </select>
          <Btn sm onClick={() => setTicked(new Set())}>Untick all</Btn>
        </div>
      )}

      <div className="ps-wrap">
        <table className="ps" style={{ width }}>
          <colgroup>
            <col style={{ width: 44 }} /><col style={{ width: phone ? 116 : 160 }} /><col style={{ width: 118 }} />{numbers && <col style={{ width: 128 }} />}<col style={{ width: 92 }} />
            <col style={{ width: 150 }} /><col style={{ width: 130 }} /><col style={{ width: 154 }} /><col style={{ width: 92 }} /><col style={{ width: 100 }} />
            <col style={{ width: 138 }} /><col style={{ width: 150 }} />{lead && <col style={{ width: 130 }} />}<col style={{ width: 180 }} />
            {columns.map((c) => <col key={c.id} style={{ width: 130 }} />)}{lead && <col style={{ width: 44 }} />}
            <col style={{ width: 154 }} /><col style={{ width: 120 }} />
            {days.map((d) => <col key={d.key} style={{ width: 112 }} />)}<col style={{ width: 110 }} />
          </colgroup>
          <thead>
            <tr>
              <th className="ps-n">
                {lead ? <input type="checkbox" aria-label="Tick every row shown" checked={allTicked}
                  onChange={() => setTicked(allTicked ? new Set() : new Set(page.map((r) => r.c.id)))} /> : "#"}
              </th>
              <th className="ps-name">Name</th><th>WhatsApp</th>{numbers && <th>Number</th>}<th>Came in</th><th>Location</th><th>Office location</th>
              <th aria-sort={sort === "high" ? "descending" : sort === "low" ? "ascending" : undefined}>
                <button type="button" className="ps-th-btn" title="Sort by budget: highest first, then lowest first, then newest first"
                  onClick={() => { setSort((s) => ({ high: "low", low: "new" })[s] ?? "high"); setLimit(PAGE); }}>
                  Budget {sort === "high" ? <ArrowDown size={12} /> : sort === "low" ? <ArrowUp size={12} /> : <ArrowUpDown size={12} />}
                </button>
              </th>
              <th>Flat type</th><th>Move-in</th>
              <th className="ps-hl">Properties</th><th>Visit</th>{lead && <th>Assigned to</th>}<th>Remark</th>
              {columns.map((c) => (
                <th key={c.id}>
                  {lead ? <button type="button" className="ps-th-btn" onClick={(e) => setPop({ kind: "column", column: c, rect: e.currentTarget.getBoundingClientRect() })}>{c.label} <ChevronDown size={12} /></button> : c.label}
                </th>
              ))}
              {lead && <th><button type="button" className="ps-th-btn" title="Add a column" aria-label="Add a column" onClick={(e) => setPop({ kind: "column", column: null, rect: e.currentTarget.getBoundingClientRect() })}><Plus size={15} /></button></th>}
              <th className="ps-hl">Status</th><th>Next follow-up</th>
              {days.map((d, i) => <th key={d.key} className={i === 0 ? "ps-today" : undefined}>{d.label}</th>)}
              <th><button type="button" className="ps-th-btn" onClick={() => setDayCount((n) => n + DAYS)}>Earlier days →</button></th>
            </tr>
          </thead>
          <tbody>
            {page.map((r, i) => (
              <Row key={r.c.id} r={r} n={i + 1} withNumber={Boolean(numbers)} lead={lead} can={canWork} ticked={ticked.has(r.c.id)} picks={picks[r.c.id] ?? NONE} people={people}
                columns={columns} extra={extra} days={days} log={byDay.get(r.c.id) ?? EMPTY} loadingDays={!dayRows} areaNames={areaNames}
                on={pop?.id === r.c.id ? pop.kind : ""} onTick={tick} onSave={save} onStatus={changeStatus} onAssign={assign} onExtra={saveExtra}
                onOpen={open} onDay={openDay} onReach={reach} onSend={send} say={say} />
            ))}
            {shown.length > limit && (
              <tr><td className="ps-more" colSpan={4}><Btn sm onClick={() => setLimit((n) => n + PAGE)}>Show {Math.min(PAGE, shown.length - limit)} more ({shown.length - limit} left)</Btn></td></tr>
            )}
            {canWork && !closed && <AddRow withNumber={Boolean(numbers)} onAdd={addNew} areaNames={areaNames} cities={crm.cityState?.cities ?? NONE} city={crm.city} say={say} />}
          </tbody>
        </table>
        {shown.length === 0 && (
          <div className="ps-empty"><Empty>{base.length && anyFilter(filters) ? "Nobody matches these filters." : closed ? "Nobody closed yet." : exec ? "No clients are assigned to you yet." : "No clients on the sheet yet."}</Empty></div>
        )}
      </div>

      {pop && (
        <Popover rect={pop.rect} width={{ flats: 400, day: 360, menu: 250, column: 250 }[pop.kind]} phone={phone} onClose={() => setPop(null)}>
          {pop.kind === "flats" && popRow && (
            <PropertiesPicker r={popRow} flats={inventory} hot={hot} picks={picks[popRow.c.id] ?? NONE} onPick={(pid) => togglePick(popRow.c.id, pid)}
              onHot={toggleHot} onSend={() => send(popRow, picks[popRow.c.id] ?? NONE)} onMarkHot={() => { setPop(null); setPanel("hot"); }} />
          )}
          {pop.kind === "day" && popRow && <DayHistory r={popRow} rows={byDay.get(popRow.c.id) ?? EMPTY} day={pop.day} days={days} invById={invById} />}
          {pop.kind === "menu" && popRow && (
            <div className="ps-menu">
              <b style={{ padding: "2px 4px 6px" }}>{popRow.c.name || "Client"}</b>
              <SendDealsButtons client={popRow.c} actorEmail={me} onToast={say} />
              {access.has(SCOPES.PARTNERS_MANAGE) && <Btn onClick={() => { setAskFor(popRow); setPop(null); }} title="Partners never see who the client is">Ask partners for a flat</Btn>}
              {!exec && <Link to={`/crm/clients?client=${popRow.c.id}`} className="crm-btn" style={{ textDecoration: "none" }}>Open full record</Link>}
              {lead && <Btn variant="danger" onClick={() => remove(popRow)}>Take off the sheet</Btn>}
            </div>
          )}
          {pop.kind === "column" && <ColumnForm column={pop.column} onSave={changeColumn} />}
        </Popover>
      )}

      {panel && (
        <Panel title={{ hot: "Hot picks", suggested: "Suggested clients", today: "Today" }[panel]} onClose={() => setPanel("")}>
          {panel === "hot" && <HotPicksPanel flats={inventory} hot={hot} onHot={toggleHot} />}
          {panel === "suggested" && (
            <Suggested clients={clients} priority={priority} onAdd={addMany} now={now} signalOf={(id) => lastSignal(id, { shortlists, touches })}
              moveInOf={(c) => ts(reqBy.get(c.id)?.move_in || ownBy.get(c.user_id)?.notes?.moveInDate) || null} />
          )}
          {panel === "today" && <Today touches={touches} shortlists={shortlists} clients={clients} rows={rows} now={now} />}
        </Panel>
      )}
      {closing && (
        <MarkClosedSheet client={closing} initialStatus="closed_by_us" onToast={say} onClose={() => setClosing(null)} onDone={() => refreshDays(closing.id)} />
      )}
      {askFor && (
        <Suspense fallback={null}>
          <RequestInventorySheet need={needFromClient(askFor.c, askFor.facts, askFor.req)} cities={crm.cityState?.cities ?? []}
            onClose={() => setAskFor(null)} onSent={() => say(`Request sent for ${askFor.c.name || "this client"}`)} />
        </Suspense>
      )}
      <Toast {...(toast ?? {})} />
    </div>
  );
}

/* ── One client ────────────────────────────────────────────────────────────── */

const Row = memo(function Row({
  r, n, withNumber, lead, can, ticked, picks, people, columns, extra, days, log, loadingDays, areaNames, on,
  onTick, onSave, onStatus, onAssign, onExtra, onOpen, onDay, onReach, onSend, say,
}) {
  const { c } = r;
  const st = statusOf(r.status);
  const put = (p) => onSave(c.id, p);
  const bad = (msg) => { say(msg, "error"); return false; };
  const next = c.next_follow_up_at;
  const moveIn = /^\d{4}-\d{2}-\d{2}/.test(r.moveIn) ? shortDate(r.moveIn) : r.moveIn;
  return (
    <tr className={ticked ? "ps-ticked" : undefined}>
      <td className="ps-n">
        {lead ? <label><input type="checkbox" aria-label={`Tick ${c.name || "client"}`} checked={ticked} onChange={() => onTick(c.id)} /><span>{n}</span></label> : n}
      </td>
      <Cell className="ps-name" can={can} text={c.name || ""} label="Name" onSave={(v) => put({ name: v })}>
        {c.name || <span className="crm-mute">No name</span>} <BrokerTag phone={c.phone} style={{ display: "inline-block" }} />
      </Cell>
      <td>
        <div className="ps-acts">
          <button type="button" className="ps-wa" title={picks.length ? `Send ${picks.length} flats on WhatsApp` : "Message on WhatsApp"}
            onClick={() => (picks.length ? onSend(r, picks) : onReach(r, "whatsapp"))}>
            {picks.length ? <><Send size={13} /> {picks.length}</> : <MessageCircle size={14} />}
            <span className="ps-sr">WhatsApp {c.name}</span>
          </button>
          <button type="button" className="ps-call" title="Call" onClick={() => onReach(r, "call")}><Phone size={13} /><span className="ps-sr">Call {c.name}</span></button>
          {can && <button type="button" className="ps-dots" title="More" onClick={(e) => onOpen("menu", c.id, e.currentTarget)}><MoreHorizontal size={15} /><span className="ps-sr">More for {c.name}</span></button>}
        </div>
      </td>
      {withNumber && <td className="crm-num">{r.phone}</td>}
      <td title={c.created_at ? `Came in on ${shortDate(c.created_at)}` : ""}>
        {r.fresh ? <span className="ps-fresh">Fresh</span> : null}<span className={r.fresh ? "crm-mute" : undefined}>{r.fresh ? ` ${weekLabel(r.week).replace(" weeks", "w").replace(" week", "w")}` : weekLabel(r.week)}</span>
      </td>
      <Cell can={can} text={r.areas.join(", ")} label="Location" list="ps-areas" guess={r.facts.localities.inferred} onSave={(v) => put({ localities: parseAreas(v, areaNames) })} />
      <Cell can={can} text={r.office} label="Office location" onSave={(v) => put({ office: v })} />
      <Cell can={can} text={budgetText(r.facts.budget)} label="Budget" placeholder="25k or 20-25k" guess={r.facts.budget.inferred} num
        onSave={(v) => { const b = parseBudget(v); return b ? put(b) : bad("Write the budget like 25k or 20-25k"); }} />
      <Cell can={can} text={r.types.join(", ")} label="Flat type" placeholder="1 BHK" guess={r.facts.flat_types.inferred}
        onSave={(v) => { const t = parseFlatTypes(v); return t ? put({ flat_types: t }) : bad("Write the flat type like 1 BHK or 2/3 BHK"); }} />
      <Cell can={can} text={localDate(r.moveIn)} type="date" label="Move-in" onSave={(v) => put({ move_in: v })}>{moveIn}</Cell>
      <td className={on === "flats" ? "ps-on" : undefined}>
        <button type="button" className={picks.length ? "ps-drop ps-drop--on" : "ps-drop"} disabled={!can} onClick={(e) => onOpen("flats", c.id, e.currentTarget)}>
          <span>{picks.length ? `${picks.length} selected` : r.sent.size ? `${r.sent.size} sent` : "Select"}</span><ChevronDown size={13} />
        </button>
      </td>
      <Cell can={can} text={r.visitAt ? localDateTime(r.visitAt) : ""} type="datetime-local" label="Visit"
        title={r.visitAt && !c.sheet_visit_at ? "Booked by the client on the site" : undefined} onSave={(v) => put({ visit_at: v ? new Date(v).toISOString() : "" })}>
        {r.visitAt ? whenLabel(r.visitAt) : ""}
      </Cell>
      {lead && (
        <td>
          <select className="ps-sel" aria-label={`Assigned to, ${c.name || "client"}`} value={r.who} onChange={(e) => onAssign([c.id], e.target.value)}>
            <option value="">Nobody</option>
            {r.who && !people.some((p) => p.email === r.who) && <option value={r.who}>{shortName(r.who)}</option>}
            {people.filter((p) => p.email === r.who || !p.cities?.length || p.cities.includes(c.city)).map((p) => <option key={p.email} value={p.email}>{shortName(p.email)}</option>)}
          </select>
        </td>
      )}
      <Cell can={can} text={c.note || ""} label="Remark" long onSave={(v) => put({ remark: v })}>{c.note ? <CodeText text={c.note} /> : null}</Cell>
      {columns.map((col) => <Cell key={col.id} can={can} text={extra[`${c.id}:${col.id}`] || ""} label={col.label} long onSave={(v) => onExtra(c.id, col.id, v)} />)}
      {lead && <td className="ps-gap" />}
      <td>
        <select className="ps-sel ps-status" aria-label={`Status, ${c.name || "client"}`} value={r.status} disabled={!can}
          style={{ background: st.bg, color: st.fg }} onChange={(e) => onStatus(r, e.target.value)}>
          {SHEET_STATUSES.map((s) => <option key={s.id} value={s.id} style={{ background: "#fff", color: C.text }}>{s.label}</option>)}
        </select>
      </td>
      <Cell can={can} text={next ? localDate(next) : ""} type="date" label="Next follow-up" title={r.dueWhy}
        className={!r.done && r.due === "overdue" ? "ps-late" : !r.done && r.due === "today" ? "ps-due" : undefined}
        onSave={(v) => put({ next_at: v ? new Date(`${v}T10:00`).toISOString() : "" })}>
        {next ? whenLabel(next).split(",")[0] : ""}
      </Cell>
      {days.map((d, i) => {
        const rows = log.get(d.key);
        const t = dayText(rows);
        return (
          <td key={d.key} className={i === 0 ? "ps-today" : undefined}>
            {rows?.length ? <button type="button" className="ps-day" onClick={(e) => onDay(c.id, d.key, e.currentTarget)}>{t || <span className="crm-mute" title="Something the client did">•</span>}</button>
              : loadingDays && i === 0 ? <span className="crm-mute">…</span> : null}
          </td>
        );
      })}
      <td className="ps-gap" />
    </tr>
  );
});

/**
 * A cell you type in, as in a spreadsheet: click, Enter, or just start typing
 * to edit; Enter or clicking away saves; Escape puts it back. onSave → false
 * keeps what was typed so it can be fixed.
 */
function Cell({ can, text, children, label, type = "text", list, placeholder, title, className, guess, num, long, onSave }) {
  const [draft, setDraft] = useState(null);
  const busy = useRef(false);
  const editing = draft !== null;
  const start = (v) => can && setDraft(v);
  const done = async () => {
    if (busy.current || draft === null) return;
    if (draft.trim() === text.trim()) { setDraft(null); return; }
    busy.current = true;
    const ok = await onSave(draft.trim());
    busy.current = false;
    if (ok !== false) setDraft(null);
  };
  const keys = (e) => {
    if (e.key === "Escape") { setDraft(null); return; }
    if (e.key === "Enter" && !(long && e.shiftKey)) { e.preventDefault(); done(); }
  };
  const cls = [className, editing && "ps-edit", num && "crm-num"].filter(Boolean).join(" ") || undefined;
  if (editing) {
    const p = { className: "ps-in", autoFocus: true, "aria-label": label, value: draft, placeholder, onChange: (e) => setDraft(e.target.value), onBlur: done, onKeyDown: keys };
    return <td className={cls}>{long ? <textarea rows={4} {...p} /> : <input type={type} list={list} {...p} />}</td>;
  }
  return (
    <td className={cls} title={title ?? (guess && text ? "Guessed from the flats they opened" : long && text ? text : undefined)}>
      <div className={guess ? "ps-cell ps-guess" : "ps-cell"} role={can ? "button" : undefined} tabIndex={can ? 0 : undefined} aria-label={`${label}: ${text || "empty"}`}
        onClick={() => start(text)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === "F2") { e.preventDefault(); start(text); }
          else if (type === "text" && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); start(e.key); }
        }}>
        {children ?? text}
      </div>
    </td>
  );
}

/** The empty row at the bottom: a name, a number, and what they want. */
function AddRow({ withNumber, onAdd, areaNames, cities, city, say }) {
  const blank = { name: "", phone: "", area: "", budget: "", types: "" };
  const [f, setF] = useState(blank);
  const [busy, setBusy] = useState(false);
  const only = cities.includes(city) ? city : cities.length === 1 ? cities[0] : "";
  const [pickedCity, setPickedCity] = useState("");
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const add = async () => {
    const budget = parseBudget(f.budget);
    const types = parseFlatTypes(f.types);
    if (!f.phone.trim()) return say("Enter their mobile number", "error");
    if (!budget) return say("Write the budget like 25k or 20-25k", "error");
    if (!types) return say("Write the flat type like 1 BHK or 2/3 BHK", "error");
    setBusy(true);
    const ok = await onAdd({ name: f.name, phone: f.phone, city: only || pickedCity || cities[0] || "Bengaluru", localities: parseAreas(f.area, areaNames), flat_types: types, ...budget });
    setBusy(false);
    if (ok) setF(blank);
    return undefined;
  };
  const inp = (k, label, more = {}) => (
    <input className="ps-in" aria-label={label} placeholder={label} value={f[k]} onChange={set(k)} onKeyDown={(e) => e.key === "Enter" && add()} {...more} />
  );
  return (
    <tr className="ps-add">
      <td className="ps-n"><Plus size={13} /></td>
      <td className="ps-name">{inp("name", "New client")}</td>
      <td>{inp("phone", "Mobile", { type: "tel", inputMode: "numeric" })}</td>{withNumber && <td />}
      <td>{!only && cities.length > 1 && (
        <select className="ps-sel" aria-label="City" value={pickedCity || cities[0]} onChange={(e) => setPickedCity(e.target.value)}>{cities.map((c) => <option key={c}>{c}</option>)}</select>
      )}</td>
      <td>{inp("area", "Location", { list: "ps-areas" })}</td><td />
      <td>{inp("budget", "Budget")}</td><td>{inp("types", "Flat type")}</td>
      <td colSpan={2}>{(f.phone || f.name) && <Btn sm variant="primary" disabled={busy} onClick={add}>{busy ? "Adding…" : "Add client"}</Btn>}</td>
    </tr>
  );
}

function ColumnForm({ column, onSave }) {
  const [label, setLabel] = useState(column?.label ?? "");
  return (
    <form className="ps-menu" onSubmit={(e) => { e.preventDefault(); onSave({ id: column?.id ?? null, label }); }}>
      <b>{column ? "Change this column" : "Add a column"}</b>
      <input className="crm-input" autoFocus maxLength={40} placeholder="Column name" aria-label="Column name" value={label} onChange={(e) => setLabel(e.target.value)} />
      <Btn variant="primary" onClick={() => onSave({ id: column?.id ?? null, label })} disabled={!label.trim()}>{column ? "Rename" : "Add column"}</Btn>
      {column && <Btn variant="danger" onClick={() => window.confirm(`Remove "${column.label}" for everyone?`) && onSave({ id: column.id, remove: true })}>Remove column</Btn>}
    </form>
  );
}
