/**
 * Phone numbers on the page, for accounts under the number lock (numberLock.js).
 *
 * Their database answers carry stand-ins instead of numbers (598xxxx556: a 5,
 * the number's first two digits, four random ones, its last three). This shows
 * every stand-in as 98•••••556, whichever screen put it there:
 *
 *   text     a Show tag (Connect in the owner and society apps). Tapping asks
 *            the server for the real number: it answers only when this person
 *            may have it, and logs the ask. Otherwise it says why — not their
 *            client; or offers to take an unassigned lead (staff); or to ask
 *            MovEazy to connect them (owners).
 *   links    Call and WhatsApp links ask the same way when pressed, and then
 *            open with the real number.
 *   boxes    a saved number in a form shows as dots; opening the box asks for
 *            it. Saved unchanged, the stand-in goes back and the server keeps
 *            the real number.
 *
 * It watches the page rather than changing 150 screens one by one, so a new
 * screen is covered from the day it is added. It works before anything is
 * painted. React keeps its own copy of the text, so changing what the text
 * node shows doesn't disturb it. A number once shown stays shown on this page.
 */

// Stand-ins as screens may write them: 5980000556, 59800 00556, +91 5980000556, 915980000556.
const STAND_IN = /(^|[^\w@./-])((?:\+?91[\s-]?)?(5\d{4}([\s-]?)\d{5}|5\d{3}[\s-]\d{3}[\s-]\d{3}|5\d{2}[\s-]\d{3}[\s-]\d{4}))(?![\w-])/g;
const last10 = (s) => String(s ?? "").replace(/\D/g, "").slice(-10);
const isAlias = (d) => /^5\d{9}$/.test(d);

/** 5980000556 → 98•••••556 (any 10-digit number: its first two and last three digits). */
export const maskNumber = (n) => {
  const d = last10(n);
  return isAlias(d) ? `${d.slice(1, 3)}•••••${d.slice(-3)}` : `${d.slice(0, 2)}•••••${d.slice(-3)}`;
};

/** Every stand-in in some text: masked, or the real number once shown (shown: alias → real). */
export function maskText(text, shown = new Map()) {
  const found = [];
  const out = String(text ?? "").replace(STAND_IN, (all, before, whole, core) => {
    const d = last10(core);
    if (shown.has(d)) return before + whole.slice(0, whole.length - core.length) + shown.get(d);
    found.push(d);
    return before + maskNumber(d);
  });
  return { text: out, found };
}

/** The whole value is one stand-in. */
const oneStandIn = (v) => {
  const { text, found } = maskText(String(v ?? "").trim());
  return found.length === 1 && text === maskNumber(found[0]) ? found[0] : "";
};

/** The number a Call or WhatsApp link goes to: { kind, phone }, or null. */
export function linkNumber(href) {
  const tel = /^tel:(.+)$/i.exec(href || "");
  const wa = /^https?:\/\/(?:wa\.me\/|api\.whatsapp\.com\/send\/?\?phone=)\+?(\d{10,15})/i.exec(href || "");
  const phone = last10(tel?.[1] ?? wa?.[1]);
  return phone.length === 10 ? { kind: tel ? "call" : "whatsapp", phone } : null;
}

const CSS = `
[data-nh="tap"] { cursor: pointer; }
[data-nh="tap"]::after { content: attr(data-nh-label); margin-left: 5px; font-size: 10px; font-weight: 700; letter-spacing: 0; color: #0B6353;
  border: 1px solid #BFD3CF; border-radius: 5px; padding: 0 4px; background: #fff; white-space: nowrap; }
input[data-nh-in] { -webkit-text-security: disc; cursor: pointer; }
.nh-toast { position: fixed; left: 50%; bottom: 24px; transform: translateX(-50%); z-index: 2147483647; max-width: min(92vw, 420px);
  background: #0E0D12; color: #fff; font: 600 13px/1.4 system-ui, sans-serif; padding: 10px 14px; border-radius: 10px; box-shadow: 0 6px 24px rgba(0,0,0,.25); }`;

const WORDS = {
  not_yours: "Not your client — only the person it's assigned to can see this number.",
  signin: "Sign in again to see numbers.",
  bad: "This number can't be read. Reload the page.",
  busy: "Couldn't reach MovEazy. Try again in a moment.",
  error: "Couldn't show this number. Try again.",
  taken: "Someone else just took this lead.",
};

let running = null;
export const numbersHidden = () => Boolean(running);
/** The real number behind a stand-in, asked the same way as a tap ("" when not allowed). */
export const requestNumber = (alias, kind = "show") => (running ? running.request(alias, kind) : Promise.resolve(""));
/** For words that aren't on the page itself (a confirm box). */
export const safeText = (text) => (running ? maskText(text, running.shown).text : String(text ?? ""));

/**
 * Start hiding. ask(standIn, { kind, action }) → { ok, phone } | { ok: false, reason }
 * (numberLock.askNumber). → stop()
 */
export function startNumberGuard(ask, root = document.body) {
  running?.stop();
  const shown = new Map();        // alias → real, once shown on this page
  const texts = new Map();        // text node → { was, now, found }
  const links = new Map();        // link → its real address
  const typed = new WeakSet();    // boxes somebody typed in
  const win = root.ownerDocument.defaultView;
  const doc = root.ownerDocument;
  const style = doc.createElement("style");
  style.textContent = CSS;
  doc.head.appendChild(style);
  const label = () => (/^\/(owners?|society)(\/|$)/.test(win.location?.pathname || "") || /^(owners?|society)\./.test(win.location?.hostname || "") ? "Connect" : "Show");

  let toastTimer = 0;
  const toast = (words) => {
    let el = doc.querySelector(".nh-toast");
    if (!el) { el = doc.createElement("div"); el.className = "nh-toast"; el.setAttribute("role", "status"); doc.body.appendChild(el); }
    el.textContent = words;
    win.clearTimeout(toastTimer);
    toastTimer = win.setTimeout(() => el.remove(), 4200);
  };

  const mark = (el) => {
    if (!el) return;
    const any = [...el.childNodes].some((n) => texts.has(n));
    if (!any) { if (el.hasAttribute("data-nh")) { el.removeAttribute("data-nh"); el.removeAttribute("data-nh-label"); } return; }
    const how = el.closest("a, button, option, select, label, [role=button]") ? "in" : "tap";
    if (el.getAttribute("data-nh") !== how) el.setAttribute("data-nh", how);
    if (how === "tap") el.setAttribute("data-nh-label", label());
  };

  const doText = (node) => {
    const el = node.parentElement;
    if (!el || /^(TEXTAREA|SCRIPT|STYLE)$/.test(el.tagName) || el.isContentEditable) return;
    // An option without a value sends its text: changing it would change the answer.
    if (el.tagName === "OPTION" && !el.hasAttribute("value")) return;
    const had = texts.get(node);
    if (had && node.data === had.now) return;
    const source = had && node.data === had.now ? had.was : node.data;
    const { text, found } = maskText(source, shown);
    if (text !== source) {
      texts.set(node, { was: source, now: text, found });
      node.data = text;
    } else if (had) texts.delete(node);
    else return;
    mark(el);
  };

  const doLink = (a) => {
    const href = a.getAttribute("href");
    if (href === "#call" || href === "#whatsapp") return;
    const to = linkNumber(href);
    if (!to || !isAlias(to.phone)) { links.delete(a); return; }
    if (shown.has(to.phone)) { a.setAttribute("href", href.replace(to.phone, shown.get(to.phone))); links.delete(a); return; }
    links.set(a, href);
    a.setAttribute("href", to.kind === "call" ? "#call" : "#whatsapp");
  };

  const doBox = (el) => {
    const n = !typed.has(el) && el !== doc.activeElement && /^(text|tel|search|)$/.test(el.getAttribute("type") ?? "") ? oneStandIn(el.value) : "";
    if (n && !shown.has(n)) el.setAttribute("data-nh-in", "");
    else if (el.hasAttribute("data-nh-in")) el.removeAttribute("data-nh-in");
  };

  const doTitle = (el) => {
    const t = el.getAttribute("title");
    const { text } = maskText(t, shown);
    if (text !== t) el.setAttribute("title", text);
  };

  const doElement = (el) => {
    if (el.tagName === "A") doLink(el);
    else if (el.tagName === "INPUT") doBox(el);
    if (el.hasAttribute("title")) doTitle(el);
  };

  const scan = (node) => {
    if (node.nodeType === 3) { doText(node); return; }
    if (node.nodeType !== 1) return;
    doElement(node);
    for (const el of node.querySelectorAll("a[href], input, [title]")) doElement(el);
    const walk = doc.createTreeWalker(node, 4);
    const found = [];
    while (walk.nextNode()) found.push(walk.currentNode);
    found.forEach(doText);
  };

  const watcher = new win.MutationObserver((list) => {
    for (const m of list) {
      if (m.type === "characterData") doText(m.target);
      else if (m.type === "attributes") {
        if (m.attributeName === "href") { if (m.target.tagName === "A") doLink(m.target); }
        else if (m.attributeName === "title") { if (m.target.hasAttribute("title")) doTitle(m.target); }
        else if (m.target.tagName === "INPUT") doBox(m.target);
      } else {
        m.addedNodes.forEach(scan);
        for (const n of m.removedNodes) if (n.nodeType === 3 && texts.delete(n)) mark(m.target);
      }
    }
    if (texts.size > 2000) for (const n of texts.keys()) if (!n.isConnected) texts.delete(n);
    if (links.size > 2000) for (const a of links.keys()) if (!a.isConnected) links.delete(a);
  });

  /** Put a real number everywhere its stand-in is on the page. */
  const reveal = (alias, real) => {
    shown.set(alias, real);
    for (const [node, t] of [...texts]) {
      if (!t.found.includes(alias)) continue;
      texts.delete(node);
      node.data = t.was;
      doText(node);
      mark(node.parentElement);
    }
    for (const [a, href] of [...links]) if (href.includes(alias)) { links.delete(a); a.setAttribute("href", href.replace(alias, real)); }
    for (const el of doc.querySelectorAll("input[data-nh-in]")) doBox(el);
    watcher.takeRecords();
  };

  /** Ask for one stand-in; handles claim and connect offers. → the real number or "". */
  const asking = new Set();
  const request = async (alias, kind) => {
    if (shown.has(alias)) return shown.get(alias);
    if (asking.has(alias)) return "";
    asking.add(alias);
    try {
      let r = await ask(alias, { kind });
      if (!r?.ok && r?.reason === "claim") {
        if (!win.confirm("This lead isn't anyone's yet. Take it? It becomes your client and you'll see the number.")) return "";
        r = await ask(alias, { action: "claim" });
      }
      if (!r?.ok && r?.reason === "owner") {
        if (!win.confirm("For privacy, MovEazy doesn't share tenants' and visitors' numbers. Ask MovEazy to connect you? Our team will call you both.")) return "";
        const c = await ask(alias, { action: "connect" });
        toast(c?.ok ? (c.already ? "Already asked — MovEazy will call you soon." : "Sent. MovEazy will call you both soon.") : WORDS[c?.reason] || WORDS.error);
        return "";
      }
      if (r?.ok && r.phone) { reveal(alias, r.phone); return r.phone; }
      toast(WORDS[r?.reason] || WORDS.error);
      return "";
    } finally {
      asking.delete(alias);
    }
  };

  const rectsOf = (node, from = 0) => {
    const range = doc.createRange();
    range.selectNodeContents(node);
    if (from > 0) range.setStart(node, from);
    return range.getClientRects ? [...range.getClientRects()] : [];
  };
  /** Was the tap on the number itself, not on the words beside it? (No layout to ask: yes.) */
  const onNumberItself = (node, e) => {
    const rects = rectsOf(node, Math.max(0, node.data.indexOf("•••••") - 2));
    return !rects.length || rects.some((r) => e.clientX >= r.left - 4 && e.clientX <= r.right + 4 && e.clientY >= r.top - 6 && e.clientY <= r.bottom + 6);
  };
  /** Or on the tag, which follows everything in the element (on the next line when it doesn't fit)? */
  const onTag = (el, e) => {
    const last = rectsOf(el).pop();
    if (!last) return false;
    const beside = e.clientX >= last.right && e.clientX <= last.right + 72 && e.clientY >= last.top - 6 && e.clientY <= last.bottom + 6;
    const below = e.clientY > last.bottom && e.clientY <= last.bottom + 24 && e.clientX <= el.getBoundingClientRect().left + 80;
    return beside || below;
  };

  const onClick = (e) => {
    const a = e.target.closest?.("a");
    const real = a && links.get(a);
    if (real) {
      if (e.type === "auxclick" && e.button !== 1) return;
      e.preventDefault();
      e.stopPropagation();
      const to = linkNumber(real);
      // WhatsApp opens a tab: open it now (allowed: it's the tap) and point it once the number is back.
      const tab = to.kind === "whatsapp" ? win.open("about:blank", "_blank") : null;
      request(to.phone, to.kind).then((phone) => {
        if (!phone) { tab?.close(); return; }
        const href = real.replace(to.phone, phone);
        if (tab) tab.location.href = href; else win.location.href = href;
      });
      return;
    }
    const el = e.type === "click" && e.target.closest?.('[data-nh="tap"]');
    if (!el) return;
    const mine = [...el.childNodes].filter((n) => texts.has(n));
    const hit = onTag(el, e) ? mine : mine.filter((n) => onNumberItself(n, e));
    if (!hit.length) return;
    e.preventDefault();
    e.stopPropagation();
    for (const alias of new Set(hit.flatMap((n) => texts.get(n).found))) request(alias, "show");
  };
  const onFocus = (e) => {
    const el = e.target;
    if (!el.hasAttribute?.("data-nh-in")) return;
    const alias = oneStandIn(el.value);
    if (!alias) return;
    request(alias, "show").then((phone) => {
      if (!phone || el.value.replace(/\D/g, "").slice(-10) !== alias) return;
      // Into React's own state, as if typed: the form now holds the real number.
      const setter = Object.getOwnPropertyDescriptor(win.HTMLInputElement.prototype, "value")?.set;
      setter ? setter.call(el, el.value.replace(/(\+?91[\s-]?)?5[\d\s-]{9,11}/, (m, p) => (p || "") + phone)) : (el.value = phone);
      el.dispatchEvent(new win.Event("input", { bubbles: true }));
      el.removeAttribute("data-nh-in");
    });
  };
  const onInput = (e) => { if (e.isTrusted !== false) typed.add(e.target); };

  // Screens that open WhatsApp from code (window.open(wa.me/…)): the tab opens
  // at once, as the tap allows, and goes to the real number once it's back.
  const realOpen = win.open;
  win.open = function open(url, target, features) {
    const to = typeof url === "string" ? linkNumber(url) : null;
    if (!to || !isAlias(to.phone)) return realOpen.call(win, url, target, features);
    if (shown.has(to.phone)) return realOpen.call(win, url.replace(to.phone, shown.get(to.phone)), target, features);
    const tab = to.kind === "whatsapp" ? realOpen.call(win, "about:blank", target || "_blank") : null;
    request(to.phone, to.kind).then((phone) => {
      if (!phone) { tab?.close(); return; }
      const href = url.replace(to.phone, phone);
      if (tab) { try { tab.opener = null; } catch { /* ignore */ } tab.location.href = href; } else win.location.href = href;
    });
    return tab;
  };

  doc.addEventListener("click", onClick, true);
  doc.addEventListener("auxclick", onClick, true);
  doc.addEventListener("focusin", onFocus, true);
  doc.addEventListener("input", onInput, true);
  scan(root);
  watcher.observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["href", "title", "value"] });

  const stop = () => {
    watcher.disconnect();
    if (win.open !== realOpen) win.open = realOpen;
    doc.removeEventListener("click", onClick, true);
    doc.removeEventListener("auxclick", onClick, true);
    doc.removeEventListener("focusin", onFocus, true);
    doc.removeEventListener("input", onInput, true);
    for (const [node, t] of texts) { if (node.data === t.now) node.data = maskText(t.was).text; node.parentElement?.removeAttribute("data-nh"); }
    for (const el of doc.querySelectorAll("input[data-nh-in]")) el.removeAttribute("data-nh-in");
    style.remove();
    if (running?.watcher === watcher) running = null;
  };
  running = { stop, shown, watcher, request };
  return stop;
}
