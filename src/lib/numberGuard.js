/**
 * Phone numbers in the CRM, hidden until tapped.
 *
 * While it runs (every staff member but the super admin: CrmShell.jsx), every
 * number on the page shows as 98•••••210, whichever screen put it there:
 *
 *   text     tapping the number shows it, and logs whose number it was. Inside
 *            a button or a link the button or link does its own job instead.
 *   links    Call and WhatsApp links work as before, and are logged; the number
 *            isn't in the link until it is pressed, so hovering shows nothing.
 *   boxes    a saved number in a form shows as dots until the box is opened
 *            (that counts as showing it). What somebody types is never hidden.
 *
 * It watches the page rather than changing 70 screens one by one, so a new
 * screen is covered from the day it is added. It works before anything is
 * painted, so a number never flashes. React keeps its own copy of the text, so
 * changing what the text node shows doesn't disturb it.
 *
 * This is what a person using the CRM sees. The number still travels to the
 * browser (Call and WhatsApp need it), so it isn't a wall against somebody who
 * opens the browser's developer tools.
 */

// Indian mobiles as people write them: 9880144556, 98801 44556, +91-98801-44556,
// 988-014-4556. Not inside a longer word, id or address.
const NUMBER = /(^|[^\w@./-])((?:\+?91[\s-]?|0)?([6-9]\d{4}([\s-]?)\d{5}|[6-9]\d{3}[\s-]\d{3}[\s-]\d{3}|[6-9]\d{2}[\s-]\d{3}[\s-]\d{4}))(?![\w-])/g;
const last10 = (s) => String(s ?? "").replace(/\D/g, "").slice(-10);
/** "60000-80000" is a budget, not a number to call. */
const isRange = (n, sep) => Boolean(sep) && n.length === 11 && Number(n.slice(0, 5)) % 500 === 0 && Number(n.slice(6)) % 500 === 0;

export const maskNumber = (n) => { const d = last10(n); return `${d.slice(0, 2)}•••••${d.slice(-3)}`; };

/** Every number in some text, masked unless `open` says it is already shown. */
export function maskText(text, open = () => false) {
  const found = [];
  const out = String(text ?? "").replace(NUMBER, (all, before, whole, core, sep) => {
    const d = last10(core);
    if (isRange(core, sep) || open(d)) return all;
    found.push(d);
    return before + maskNumber(d);
  });
  return { text: out, found };
}

/** The whole value is one number. */
const oneNumber = (v) => {
  const { text, found } = maskText(String(v ?? "").trim());
  return found.length === 1 && text === maskNumber(found[0]) ? found[0] : "";
};

/** The number a Call or WhatsApp link goes to: { kind, phone }, or null. */
export function linkNumber(href) {
  const tel = /^tel:(.+)$/i.exec(href || "");
  const wa = /^https?:\/\/(?:wa\.me\/|api\.whatsapp\.com\/send\/?\?phone=)\+?(\d{10,15})/i.exec(href || "");
  const phone = last10(tel?.[1] ?? wa?.[1]);
  return phone.length === 10 ? { kind: tel ? "call_number" : "whatsapp_number", phone } : null;
}

const CSS = `
[data-nh="tap"] { cursor: pointer; }
[data-nh="tap"]::after { content: "Show"; margin-left: 5px; font-size: 10px; font-weight: 700; letter-spacing: 0; color: #0B6353;
  border: 1px solid #BFD3CF; border-radius: 5px; padding: 0 4px; background: #fff; white-space: nowrap; }
input[data-nh-in] { -webkit-text-security: disc; cursor: pointer; }`;

let running = null;
export const numbersHidden = () => Boolean(running);
/** For words that aren't on the page itself (a confirm box). */
export const safeText = (text) => (running ? maskText(text, (d) => running.open.has(d)).text : String(text ?? ""));

/** Start hiding. onNumber(kind, phone) hears every number shown, called or messaged. → stop() */
export function startNumberGuard(onNumber, root = document.body) {
  running?.stop();
  const open = new Set();         // numbers shown since the page loaded
  const texts = new Map();        // text node → { was, now, found }
  const links = new Map();        // link → its real address
  const typed = new WeakSet();    // boxes somebody typed in
  const win = root.ownerDocument.defaultView;
  const doc = root.ownerDocument;
  const style = doc.createElement("style");
  style.textContent = CSS;
  doc.head.appendChild(style);

  const mark = (el) => {
    if (!el) return;
    const any = [...el.childNodes].some((n) => texts.has(n));
    if (!any) { if (el.hasAttribute("data-nh")) el.removeAttribute("data-nh"); return; }
    const how = el.closest("a, button, option, select, label, [role=button]") ? "in" : "tap";
    if (el.getAttribute("data-nh") !== how) el.setAttribute("data-nh", how);
  };

  const doText = (node) => {
    const el = node.parentElement;
    if (!el || /^(TEXTAREA|SCRIPT|STYLE)$/.test(el.tagName) || el.isContentEditable) return;
    // An option without a value sends its text: changing it would change the answer.
    if (el.tagName === "OPTION" && !el.hasAttribute("value")) return;
    const had = texts.get(node);
    if (had && node.data === had.now) return;
    const { text, found } = maskText(node.data, (d) => open.has(d));
    if (found.length) {
      texts.set(node, { was: node.data, now: text, found });
      node.data = text;
    } else if (had) texts.delete(node);
    else return;
    mark(el);
  };

  const doLink = (a) => {
    const href = a.getAttribute("href");
    const to = linkNumber(href);
    if (!to) { if (href !== "#call" && href !== "#whatsapp") links.delete(a); return; }
    links.set(a, href);
    a.setAttribute("href", to.kind === "call_number" ? "#call" : "#whatsapp");
  };

  const doBox = (el) => {
    const n = !typed.has(el) && el !== doc.activeElement && /^(text|tel|search|)$/.test(el.getAttribute("type") ?? "") ? oneNumber(el.value) : "";
    if (n && !open.has(n)) el.setAttribute("data-nh-in", "");
    else if (el.hasAttribute("data-nh-in")) el.removeAttribute("data-nh-in");
  };

  const doTitle = (el) => {
    const t = el.getAttribute("title");
    const { text, found } = maskText(t);
    if (found.length) el.setAttribute("title", text);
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
    // Rows that left the page: forget them.
    if (texts.size > 2000) for (const n of texts.keys()) if (!n.isConnected) texts.delete(n);
    if (links.size > 2000) for (const a of links.keys()) if (!a.isConnected) links.delete(a);
  });

  const show = (numbers) => {
    for (const n of new Set(numbers)) {
      if (open.has(n)) continue;
      open.add(n);
      onNumber("show_number", n);
    }
    for (const [node, t] of [...texts]) {
      if (!t.found.some((n) => open.has(n))) continue;
      texts.delete(node);
      node.data = t.was;
      doText(node);
      mark(node.parentElement);
    }
    for (const el of doc.querySelectorAll("input[data-nh-in]")) doBox(el);
  };

  const rectsOf = (node, from = 0) => {
    const range = doc.createRange();
    range.selectNodeContents(node);
    if (from > 0) range.setStart(node, from);
    return range.getClientRects ? [...range.getClientRects()] : [];
  };
  /** Was the tap on the number itself, not on the words beside it? (No layout to ask: yes.) */
  const onNumberItself = (node, e) => {
    const rects = rectsOf(node, node.data.indexOf("•••••") - 2);
    return !rects.length || rects.some((r) => e.clientX >= r.left - 4 && e.clientX <= r.right + 4 && e.clientY >= r.top - 6 && e.clientY <= r.bottom + 6);
  };
  /** Or on the Show tag, which follows everything in the element (on the next line when it doesn't fit)? */
  const onTag = (el, e) => {
    const last = rectsOf(el).pop();
    if (!last) return false;
    const beside = e.clientX >= last.right && e.clientX <= last.right + 48 && e.clientY >= last.top - 6 && e.clientY <= last.bottom + 6;
    const below = e.clientY > last.bottom && e.clientY <= last.bottom + 24 && e.clientX <= el.getBoundingClientRect().left + 56;
    return beside || below;
  };

  const onClick = (e) => {
    const a = e.target.closest?.("a");
    const real = a && links.get(a);
    if (real) {
      if (e.type === "auxclick" && e.button !== 1) return;
      const to = linkNumber(real);
      a.setAttribute("href", real);
      links.delete(a);
      watcher.takeRecords();
      onNumber(to.kind, to.phone);
      // Hidden again once the browser has followed it.
      win.setTimeout(() => { if (running?.watcher === watcher) doLink(a); }, 400);
      return;
    }
    const el = e.type === "click" && e.target.closest?.('[data-nh="tap"]');
    if (!el) return;
    const mine = [...el.childNodes].filter((n) => texts.has(n));
    const hit = onTag(el, e) ? mine : mine.filter((n) => onNumberItself(n, e));
    if (!hit.length) return;
    e.preventDefault();
    e.stopPropagation();
    show(hit.flatMap((n) => texts.get(n).found));
  };
  const onFocus = (e) => {
    if (e.target.hasAttribute?.("data-nh-in")) { const n = oneNumber(e.target.value); e.target.removeAttribute("data-nh-in"); if (n) show([n]); }
  };
  const onInput = (e) => { typed.add(e.target); };

  doc.addEventListener("click", onClick, true);
  doc.addEventListener("auxclick", onClick, true);
  doc.addEventListener("focusin", onFocus, true);
  doc.addEventListener("input", onInput, true);
  scan(root);
  watcher.observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["href", "title", "value"] });

  const stop = () => {
    watcher.disconnect();
    doc.removeEventListener("click", onClick, true);
    doc.removeEventListener("auxclick", onClick, true);
    doc.removeEventListener("focusin", onFocus, true);
    doc.removeEventListener("input", onInput, true);
    for (const [node, t] of texts) { if (node.data === t.now) node.data = t.was; node.parentElement?.removeAttribute("data-nh"); }
    for (const [a, href] of links) if (/^#(call|whatsapp)$/.test(a.getAttribute("href"))) a.setAttribute("href", href);
    for (const el of doc.querySelectorAll("input[data-nh-in]")) el.removeAttribute("data-nh-in");
    style.remove();
    if (running?.watcher === watcher) running = null;
  };
  running = { stop, open, watcher };
  return stop;
}
