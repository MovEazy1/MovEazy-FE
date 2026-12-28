/**
 * The rental agreement, in the shop's own format (rent_shop_agreements.sql).
 *
 * buildAgreement(doc) turns the saved details into blocks of text. The page
 * (components/rent/AgreementPaper.jsx) and the PDF (agreementPdf.js) both draw
 * those blocks, so what people read is what gets printed. The clauses are the
 * shop's, word for word; only the details change.
 *
 * Below that: the shop's form — empty, from a saved agreement, for a new
 * tenant, for a renewal — and what it sends.
 */
import { cityLabel } from "./cities";

/* ── Numbers and dates in words ────────────────────────────────────────────── */

const ONES = ["Zero", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen",
  "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

/** 119950 → "One Lakh Nineteen Thousand Nine Hundred Fifty". */
export function inWords(num) {
  const n = Math.floor(Number(num) || 0);
  if (n < 20) return ONES[n];
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? `-${ONES[n % 10]}` : "");
  for (const [size, name] of [[10000000, "Crore"], [100000, "Lakh"], [1000, "Thousand"], [100, "Hundred"]]) {
    if (n >= size) return `${inWords(Math.floor(n / size))} ${name}${n % size ? ` ${inWords(n % size)}` : ""}`;
  }
  return "";
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** "2026-08-12" (or an ISO time) → [2026, 8, 12], without time zones moving the day. */
const ymd = (d) => /^(\d{4})-(\d{2})-(\d{2})/.exec(String(d || ""))?.slice(1).map(Number) || null;
const two = (n) => String(n).padStart(2, "0");
export const ordinal = (n) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th"}`;
const rupees = (n) => `Rs.${Number(n).toLocaleString("en-IN")}/-`;
const months = (n) => `${n} (${inWords(n)}) month${Number(n) === 1 ? "" : "s"}`;

/* ── The agreement ─────────────────────────────────────────────────────────── */

const b = (t) => ({ t: String(t), b: true });
const h = (t) => ({ t: String(t), b: true, u: true });
const clean = (s) => String(s ?? "").replace(/\s+/g, " ").trim();
const noDot = (s) => clean(s).replace(/[.,\s]+$/, "");

const who = (name, d = {}) => `${d.title || "Mr."} ${clean(name).toUpperCase()}`;
const his = (d = {}) => (/^(Mrs|Ms)/.test(d.title || "") ? "her" : "his");
const parent = (d = {}) => (clean(d.parent) ? `${d.relation || "S/o."} ${noDot(d.parent)}` : "");

/** Rooms, as the schedule describes them. */
export const ROOMS = {
  "1 RK": "One Room, One Kitchen, attached bathroom and toilet",
  "1 BHK": "One Bedroom, One Hall, One Kitchen, attached bathroom and toilet",
  "2 BHK": "Two Bedrooms, One Hall, One Kitchen, attached bathroom and toilet",
  "3 BHK": "Three Bedrooms, One Hall, One Kitchen, attached bathrooms and toilets",
  "4 BHK": "Four Bedrooms, One Hall, One Kitchen, attached bathrooms and toilets",
};

/**
 * Blocks: { k: "title" | "h" | "sub" | "p" | "item" | "sign", runs: [{ t, b?, u? }], tight?, keep? }.
 * tight: no space after it. keep: stays on one page with the signatures (true, or its lines). sign: { k, no, name, role }.
 */
export function buildAgreement(doc) {
  const d = doc?.details || {};
  const owner = d.owner || {};
  const tenant = d.tenant || {};
  const made = ymd(d.made_on) || ymd(doc?.created_at) || ymd(doc?.start_date);
  const start = ymd(doc?.start_date);
  const dur = Number(doc?.duration_months) || 11;
  const place = noDot(d.address);
  const inc = Number(d.increment_pct) || 0;
  const paint = d.repaint_months === "" || d.repaint_months == null ? 1 : Number(d.repaint_months);
  const notice = Number(d.notice_months) || 1;
  const L = b("LESSEE");
  const out = [];
  const add = (k, runs, extra) => out.push({ k, runs: runs.filter((r) => r && r !== "").map((r) => (typeof r === "string" ? { t: r } : r)), ...extra });
  const p = (...runs) => add("p", runs);
  const line = (...runs) => add("p", runs, { tight: true });
  let no = 0;
  const clause = (name, ...runs) => add("p", name ? [b(`${++no}. `), h(`${name}:`), " ", ...runs] : [b(`${++no}. `), ...runs]);

  add("title", [b("RENTAL AGREEMENT")]);
  p(b(`This RENTAL AGREEMENT is made and executed at ${noDot(d.made_at) || cityLabel(doc?.city)} on ${made
    ? `${ordinal(made[2])} Day of ${MONTHS[made[1] - 1]} ${made[0]} (${two(made[2])}-${two(made[1])}-${made[0]})` : "________"} by and between: -`));
  p(b([who(doc?.owner_name, owner), clean(owner.age) && `Aged about ${clean(owner.age)} years`, parent(owner),
    clean(owner.address) && `Residing at ${noDot(owner.address)}`].filter(Boolean).join(", ") + "."));
  p('Hereinafter called as the "', b("OWNER / LESSOR"), `" (which expression shall mean and include wherever the context so requires admits ${his(owner)} heirs, executors, representatives and assigns) of the `, b("ONE PART"), ":");
  p(b("AND:-"));
  p(b(who(doc?.tenant_name, tenant)));
  const lines = [clean(tenant.age) && `Aged about ${clean(tenant.age)} years,`, parent(tenant) && `${parent(tenant)},`].filter(Boolean);
  lines.forEach((t, i) => (i < lines.length - 1 ? line(t) : p(t)));
  if (clean(tenant.address)) {
    line(b("Permanent Address:"));
    (doc?.tenant_aadhaar ? line : p)(`${noDot(tenant.address)}.`);
  }
  if (doc?.tenant_aadhaar) p(`Aadhaar No. ${doc.tenant_aadhaar}.`);
  p('Hereinafter, called as the "', L, `" (which expression shall mean and include wherever the context so requires, admits ${his(tenant)} heirs, executors, representatives and assigns) of the `, b("OTHER PART"), ".");
  p(b("WITNESSES AS FOLLOWS:"));
  line("Whereas the Lessor is the absolute owner of the residential premises situated at ", b(place),
    ", which are more fully described in the schedule written hereunder and hereinafter referred to as the ", b('"Schedule Property"'), ".");
  p("Whereas the Lessor has agreed to grant a rent of the said premises to the ", L, " under the following terms and conditions:");

  clause("DURATION", "The duration of the Lease shall be for a period of ", b(`${months(dur)} only`), ", commencing from ",
    b(start ? `${two(start[2])}.${two(start[1])}.${start[0]}` : "________"),
    " and is subject to renewal thereafter under mutually agreed terms and conditions by the Lessor to the LESSEE.",
    ...(inc ? [" After ", b(`${dur} month${dur === 1 ? "" : "s"}`), " with an enhancement of ", b(`${inc}%`), " in the monthly rent."] : []));
  clause("RENT", "The monthly rent payable by the ", L, " to the Lessor for the Schedule Premises shall be ",
    b(`${rupees(doc?.rent || 0)} (Rupees ${inWords(doc?.rent)} Only)`), " per month. ",
    d.maintenance === "included" ? "Inclusive of maintenance charges."
      : Number(d.maintenance_amount) > 0 ? `Exclusive of maintenance charges of ${rupees(d.maintenance_amount)} per month.` : "Exclusive of maintenance charges.",
    " This amount shall be paid every month within ", b(`${ordinal(Number(d.rent_due_day) || 5)} day`), " of subsequent month.");
  clause("ELECTRICITY AND WATER CHARGES", "The ", L, " shall pay the electricity and water charges separately to the concerned department regularly as per the bill.");
  clause("INTERNAL MAINTENANCE", "The ", L, " shall maintain the schedule property in a state of good order and condition and shall not cause any damage or disfigurement to the schedule property there in always expecting fair wear and tear.");
  clause("ADDITIONS AND ALTERATIONS", "The ", L, " shall not make any additions or alterations in the premises, without written consent of Lessor.");
  clause("USER", "The schedule property shall be used by the ", L, " only for ", b("RESIDENTIAL PURPOSE ONLY"), " and shall not use for any unlawful or business purpose.");
  if (Number(doc?.deposit) > 0) {
    clause("DEPOSIT", "The ", L, " has paid a sum of ", b(`${rupees(doc.deposit)} (Rupees ${inWords(doc.deposit)} Only)`),
      " to the Lessor as security. The same amount shall be refundable by the Lessor to the ", L,
      " without any interest at the time of vacating the schedule premises after deducting any arrears of rent, damages, painting and cleaning charges.");
  }
  clause("LIABLE FOR DAMAGES", "It is agreed that any damages caused by the LESSEE in the schedule premises shall be made good by the LESSEE promptly.");
  clause("SUB LEASE", "The LESSEE shall not be entitled or permitted to assign, underlet or sublet the Schedule Premises or any part thereof or part with possession of the demised property or any part thereof to anybody whatsoever.");
  clause("INSPECTION", "The Lessor or their representatives shall inspect the schedule premises at all reasonable hours with prior intimation.");
  clause("TERMINATION OF LEASE", b(`LESSEE shall give ${months(notice)}`), " notice in writing may terminate this agreement.");
  clause("", "The LESSEE shall not cause any damage to the fixed fixtures on the above said property. Any damage caused shall be repaired at the cost of the LESSEE.");
  clause("", "In case of any major damage done to the schedule premises, the cost shall be deducted from the security deposit at the time of vacating the premises or the LESSEE can replace them with ", b("SAME BRAND"), " of the damaged material.");
  if (paint > 0) {
    clause("PAINTING CHARGES", "The LESSEE shall pay ", b(`${inWords(paint)} Month${paint === 1 ? "" : "s"} rent`), " towards repainting charges at the time of vacating the premises.");
  }
  p("Notwithstanding what is stated above, the agreement shall be liable to be revoked by the Lessor, if the LESSEE is in default in the payment of the rent and /or other charges for one months after the same have fallen due or if the LESSEE commits breach of any terms and conditions of this agreement.");

  add("h", [h("SCHEDULE PROPERTY")]);
  p("The residential premises situated at ", b(`${place}, consisting of ${noDot(d.rooms) || ROOMS[d.flat_type] || noDot(d.flat_type) || "the residential flat"} with`), " water and electricity facilities.");
  const fittings = (d.fittings || []).filter((f) => clean(f?.name));
  if (fittings.length) {
    add("sub", [h("Fittings & Fixtures:-")]);
    fittings.forEach((f, i) => add("item", [`${clean(f.name)} - ${clean(f.qty) || 0}`], { no: i + 1, tight: i < fittings.length - 1 }));
  }
  add("p", ["IN WITNESS WHEREOF THE PARTIES HAVE EXECUTED THIS AGREEMENT IN THE PRESENCE OF THE FOLLOWING ON THE DAY, MONTH AND YEAR AS FIRST ABOVE MENTIONED."], { keep: 6 }); // the signatures never stand alone on a page
  add("p", [h("WITNESSES:")], { tight: true, keep: true });
  out.push({ k: "sign", no: 1, name: clean(doc?.owner_name), role: "LESSOR / OWNER" });
  out.push({ k: "sign", no: 2, name: clean(doc?.tenant_name), role: "LESSEE / TENANT" });
  return out;
}

/** The PDF's file name: "Rent agreement - Sam.pdf". */
export const pdfName = (doc) => `Rent agreement - ${clean(doc?.tenant_name).replace(/[^A-Za-z0-9 .-]/g, "") || "MovEazy"}.pdf`;

/* ── The shop's form ───────────────────────────────────────────────────────── */

export const TITLES = ["Mr.", "Mrs.", "Ms."];
export const RELATIONS = ["S/o.", "D/o.", "W/o.", "C/o."];
export const FLAT_TYPES = Object.keys(ROOMS);
const FITTINGS = [["Ceiling Fans", 2], ["Tube Lights", 0], ["Geyser", 1], ["Exhaust Fan", 0]];
const person = () => ({ title: "Mr.", name: "", age: "", relation: "S/o.", parent: "", address: "", mobile: "", email: "" });
const str = (v) => (v == null ? "" : String(v));

/** Today here, as a date box wants it. */
export const today = (now = new Date()) => `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
const newKey = () => crypto.randomUUID();

export const emptyShopForm = (city = "Bengaluru") => ({
  id: "", client_key: newKey(), renewed_from: "", source: "shop", city,
  flat_no: "", building: "", floor: "", street: "", area: "", pincode: "", flat_type: "1 BHK", rooms: ROOMS["1 BHK"], map_link: "",
  owner: person(), tenant: { ...person(), aadhaar: "" }, broker: { name: "", mobile: "", email: "" },
  rent: "", deposit: "", start_date: "", duration_months: "11", made_on: today(), made_at: "",
  increment_pct: "5", rent_due_day: "5", notice_months: "1", repaint_months: "1",
  maintenance: "extra", maintenance_amount: "",
  fittings: FITTINGS.map(([name, qty]) => ({ name, qty: String(qty) })),
});

/** A saved agreement (the shop's own, or an online request) in the form, to edit. */
export function formFromAgreement(a) {
  const d = a.details || {};
  const parts = d.address_parts || {};
  const base = emptyShopForm(a.city);
  const party = (role) => (a.parties || []).find((x) => x.role === role) || {};
  const one = (role) => ({ ...person(), ...(d[role] || {}), name: str(party(role).name), mobile: str(party(role).mobile), email: str(party(role).email) });
  const type = FLAT_TYPES.find((t) => t.replace(/\s/g, "") === str(d.flat_type).replace(/\s/g, "").toUpperCase()) || str(d.flat_type) || base.flat_type;
  const has = (v, fallback) => (v == null || v === "" ? fallback : str(v));
  const owner = one("owner");
  return {
    ...base, id: a.id, client_key: "", source: a.source || "online",
    flat_no: str(parts.flat_no), building: str(parts.building), floor: str(parts.floor),
    street: [parts.street, parts.locality !== d.area && parts.locality].filter(Boolean).join(", "), area: str(d.area), pincode: str(parts.pincode),
    flat_type: type, rooms: str(d.rooms) || ROOMS[type] || "", map_link: a.map_pinned ? str(a.map_url) : "",
    owner: { ...owner, address: owner.address || str(d.owner_address) },
    tenant: { ...one("tenant"), aadhaar: str(a.tenant_aadhaar) },
    broker: { name: str(party("broker").name), mobile: str(party("broker").mobile), email: str(party("broker").email) },
    rent: str(a.rent), deposit: str(a.deposit), start_date: str(a.start_date).slice(0, 10), duration_months: has(a.duration_months, "11"),
    made_on: str(d.made_on) || today(), made_at: str(d.made_at),
    increment_pct: has(d.increment_pct, "5"), rent_due_day: has(d.rent_due_day, "5"), notice_months: has(d.notice_months, "1"),
    repaint_months: has(d.repaint_months, "1"), maintenance: d.maintenance || base.maintenance, maintenance_amount: str(d.maintenance_amount),
    fittings: d.fittings ? d.fittings.map((f) => ({ name: str(f.name), qty: str(f.qty) })) : base.fittings,
  };
}

const asNew = (f) => ({ ...f, id: "", client_key: newKey(), source: "shop", made_on: today() });

/** Same flat, owner, broker and terms for the next tenant: the last tenant's details and dates are left out. */
export const copyForm = (a) => ({ ...asNew(formFromAgreement(a)), start_date: "", tenant: { ...person(), aadhaar: "" } });

/** The same people again, from the day the old one ends, with the increase it agreed. */
export function renewForm(a) {
  const f = asNew(formFromAgreement(a));
  const up = 1 + (Number(f.increment_pct) || 0) / 100;
  return { ...f, renewed_from: a.id, start_date: str(a.renewal_date).slice(0, 10), rent: String(Math.round((Number(a.rent) || 0) * up)) };
}

/** "No. 14, Ground Floor, Temple Street, HSR Layout, Bangalore-560102". */
export function fullAddress(f) {
  const seen = new Set();
  return [f.flat_no, f.building, f.floor, f.street, f.area, [cityLabel(f.city), clean(f.pincode)].filter(Boolean).join("-")]
    .map(noDot).filter((x) => x && !seen.has(x.toLowerCase()) && seen.add(x.toLowerCase())).join(", ");
}

/** What the database takes (rent_shop_save). */
export function toShopPayload(f) {
  const contact = (x) => ({ name: clean(x.name), mobile: clean(x.mobile), email: clean(x.email) });
  const printed = ({ title, age, relation, parent: of, address }) => ({ title, age: clean(age), relation, parent: clean(of), address: clean(address) });
  return {
    id: f.id || null, client_key: f.client_key || null, renewed_from: f.renewed_from || null, city: f.city,
    rent: f.rent, deposit: f.deposit || 0, start_date: f.start_date, duration_months: f.duration_months,
    aadhaar: f.tenant.aadhaar, map_link: clean(f.map_link),
    owner: contact(f.owner), tenant: contact(f.tenant), broker: contact(f.broker),
    details: {
      address: fullAddress(f), area: clean(f.area),
      address_parts: { flat_no: clean(f.flat_no), building: clean(f.building), floor: clean(f.floor), street: clean(f.street), pincode: clean(f.pincode) },
      flat_type: f.flat_type, rooms: clean(f.rooms), owner: printed(f.owner), owner_address: clean(f.owner.address), tenant: printed(f.tenant),
      made_on: f.made_on, made_at: clean(f.made_at), increment_pct: f.increment_pct, rent_due_day: f.rent_due_day, notice_months: f.notice_months,
      repaint_months: f.repaint_months, maintenance: f.maintenance, maintenance_amount: f.maintenance === "extra" ? f.maintenance_amount : "",
      fittings: f.fittings.filter((x) => clean(x.name)).map((x) => ({ name: clean(x.name), qty: clean(x.qty) || "0" })),
    },
  };
}

// The PDF's letters: English, European accents, ordinary punctuation.
// eslint-disable-next-line no-control-regex
const PRINTS = /^[\x09\x0A\x0D\x20-\x7E\u00A0-\u00FF\u2013\u2014\u2018\u2019\u201C\u201D\u2022\u2026\u20B9]*$/;
const MOBILE = /^(?:\+?91|0)?[5-9]\d{9}$/;   // 5…: a number the number lock is hiding
const okMobile = (v) => MOBILE.test(String(v || "").replace(/[\s-]/g, ""));
const okEmail = (v) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(clean(v));

/** What's wrong with the form: { field: message }, empty when it can be saved. */
export function checkShopForm(f) {
  const e = {};
  const need = (key, v, msg) => { if (!clean(v)) e[key] = msg; };
  need("flat_no", f.flat_no || f.building || f.street, "Enter the flat or house number.");
  need("area", f.area, "Enter the area.");
  if (clean(f.pincode) && !/^\d{6}$/.test(clean(f.pincode))) e.pincode = "A pincode has 6 digits.";
  if (clean(f.map_link) && !/^https:\/\/(maps\.app\.goo\.gl\/|goo\.gl\/maps\/|maps\.google\.|(www\.)?google\.[a-z.]{2,6}\/maps)/i.test(clean(f.map_link))) e.map_link = "Paste a Google Maps link, or leave it empty.";
  need("owner.name", f.owner.name, "Enter the owner's name.");
  need("tenant.name", f.tenant.name, "Enter the tenant's name.");
  if (!okMobile(f.tenant.mobile)) e["tenant.mobile"] = "Enter the tenant's 10-digit mobile.";
  for (const role of ["owner", "tenant", "broker"]) {
    if (clean(f[role].mobile) && !okMobile(f[role].mobile)) e[`${role}.mobile`] = "Enter a 10-digit mobile.";
    if (clean(f[role].email) && !okEmail(f[role].email)) e[`${role}.email`] = "Check this email.";
  }
  const aad = String(f.tenant.aadhaar || "").replace(/\D/g, "");
  if (aad && aad.length !== 12) e["tenant.aadhaar"] = "An Aadhaar number has 12 digits.";
  if (!(Number(f.rent) > 0)) e.rent = "Enter the monthly rent.";
  if (!(Number(f.deposit || 0) >= 0)) e.deposit = "Check the deposit.";
  need("start_date", f.start_date, "Pick the start date.");
  if (!(Number(f.duration_months) >= 1 && Number(f.duration_months) <= 120)) e.duration_months = "Enter the number of months.";
  const words = { flat_no: f.flat_no, building: f.building, floor: f.floor, street: f.street, area: f.area, rooms: f.rooms, made_at: f.made_at };
  for (const role of ["owner", "tenant"]) for (const k of ["name", "parent", "address"]) words[`${role}.${k}`] = f[role][k];
  for (const [k, v] of Object.entries(words)) if (!PRINTS.test(String(v || ""))) e[k] = "Please type this in English letters.";
  if (f.fittings.some((x) => !PRINTS.test(x.name + x.qty))) e.fittings = "Please type the fittings in English letters.";
  return e;
}
