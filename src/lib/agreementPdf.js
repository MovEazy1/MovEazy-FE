/**
 * The agreement as a PDF, drawn from the same blocks as the page
 * (agreementDoc.js). Loaded only when someone downloads or prints: pdf-lib is big.
 *
 * stampSpace leaves the top three quarters of page 1 empty, for printing onto
 * e-stamp paper, as the shop's own format does.
 */
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { buildAgreement, pdfName } from "./agreementDoc";

const PAGE = [595.28, 841.89]; // A4
const M = { left: 72, right: 45, top: 48, bottom: 44 };
const WIDTH = PAGE[0] - M.left - M.right;
const SIZE = 11;
const LEAD = 13.4;
const GAP = 9.5;
const STAMP_TOP = 0.74;

/** Letters the built-in fonts have; ₹ is written out. */
const safe = (s) => String(s).replace(/₹\s?/g, "Rs.").replace(/[\t\n\r]+/g, " ")
   
  .replace(/[^\x20-\x7E\u00A0-\u00FF\u2013\u2014\u2018\u2019\u201C\u201D\u2022\u2026]/g, "?");

export async function agreementPdf(doc, { stampSpace = false } = {}) {
  const pdf = await PDFDocument.create();
  pdf.setTitle(pdfName(doc).replace(/\.pdf$/, ""));
  pdf.setCreator("MovEazy");
  const [regular, bold] = await Promise.all([pdf.embedFont(StandardFonts.Helvetica), pdf.embedFont(StandardFonts.HelveticaBold)]);
  const ink = rgb(0, 0, 0);
  // The font's own measure takes off kerning, which drawText doesn't apply: add up the letters.
  const letters = new Map();
  const wide = (font, t, size) => {
    let w = 0;
    for (const c of t) {
      const k = (font === bold ? "b" : "r") + c;
      if (!letters.has(k)) letters.set(k, font.widthOfTextAtSize(c, 1000));
      w += letters.get(k);
    }
    return (w * size) / 1000;
  };
  let page = pdf.addPage(PAGE);
  let y = PAGE[1] - (stampSpace ? PAGE[1] * STAMP_TOP : M.top);
  const room = (need) => {
    if (y - need >= M.bottom) return;
    page = pdf.addPage(PAGE);
    y = PAGE[1] - M.top;
  };
  const draw = (t, x, { b, u } = {}, size = SIZE) => {
    const font = b ? bold : regular;
    page.drawText(t, { x, y, size, font, color: ink });
    const w = wide(font, t, size);
    if (u) page.drawLine({ start: { x, y: y - 1.8 }, end: { x: x + w, y: y - 1.8 }, thickness: 0.8, color: ink });
    return w;
  };

  // Words, each made of pieces (a bold word followed by a plain comma is one word).
  const words = (runs, size) => {
    const out = [];
    let word = null;
    for (const r of runs) {
      for (const part of safe(r.t).split(/( +)/)) {
        if (!part) continue;
        if (/^ +$/.test(part)) { if (word) word.u = Boolean(r.u); word = null; continue; }
        // a string longer than a line is cut to fit
        const font = r.b ? bold : regular;
        let rest = part;
        while (rest) {
          let n = rest.length;
          while (n > 1 && wide(font, rest.slice(0, n), size) > WIDTH) n--;
          const w = wide(font, rest.slice(0, n), size);
          if (!word || n < rest.length) { word = { pieces: [], w: 0, u: false }; out.push(word); }
          word.pieces.push({ t: rest.slice(0, n), b: r.b, u: r.u, w });
          word.w += w;
          rest = rest.slice(n);
        }
      }
    }
    return out;
  };

  const paragraph = (runs, { size = SIZE, lead = LEAD, x = M.left, width = WIDTH, center = false } = {}) => {
    const space = wide(regular, " ", size);
    const lines = [];
    let line = [], w = 0;
    for (const wd of words(runs, size)) {
      if (line.length && w + space + wd.w > width) { lines.push({ line, w }); line = []; w = 0; }
      w += (line.length ? space : 0) + wd.w;
      line.push(wd);
    }
    if (line.length) lines.push({ line, w });
    lines.forEach(({ line: ws, w: lw }, i) => {
      // no lone first or last line of a paragraph on a page
      if (lines.length > 1 && (i === 0 || i === lines.length - 2)) room(lead * 2);
      else room(lead);
      y -= lead;
      const justify = !center && i < lines.length - 1 && ws.length > 1;
      const gap = justify ? space + (width - lw) / (ws.length - 1) : space;
      let at = center ? x + (width - lw) / 2 : x;
      ws.forEach((wd, j) => {
        for (const p of wd.pieces) at += draw(p.t, at, p, size);
        if (wd.u && j < ws.length - 1) page.drawLine({ start: { x: at, y: y - 1.8 }, end: { x: at + gap, y: y - 1.8 }, thickness: 0.8, color: ink });
        at += gap;
      });
    });
  };

  const SIGN = 62;
  for (const block of buildAgreement(doc)) {
    if (block.k === "title") { paragraph(block.runs, { size: 14, lead: 17, center: true }); y -= GAP; continue; }
    if (block.k === "h") { room(LEAD * 5); paragraph(block.runs, { size: 12, lead: 15, center: true }); y -= GAP; continue; }
    if (block.k === "sub") { room(LEAD * 4); paragraph(block.runs, { size: 13, lead: 16 }); y -= 7; continue; }
    if (block.k === "item") {
      room(LEAD);
      page.drawText(`${block.no}.`, { x: M.left, y: y - LEAD, size: SIZE, font: regular, color: ink });
      paragraph(block.runs, { x: M.left + 36, width: WIDTH - 36 });
      if (!block.tight) y -= GAP;
      continue;
    }
    if (block.k === "sign") {
      // Room above the name to sign in; the witness signs on the left.
      room(SIGN);
      y -= SIGN - 14;
      const name = safe(block.name);
      const mid = M.left + WIDTH * 0.79;
      const at = (t) => Math.min(mid - wide(bold, t, SIZE) / 2, PAGE[0] - M.right - wide(bold, t, SIZE));
      draw(name, at(name), { b: true });
      y -= 14;
      draw(`${block.no}.`, M.left, { b: true });
      draw(block.role, at(block.role), { b: true, u: true });
      continue;
    }
    if (block.keep) room(LEAD * (block.keep === true ? 1 : block.keep) + SIGN * 2);
    paragraph(block.runs);
    if (!block.tight) y -= GAP;
  }
  return pdf.save();
}

export const pdfBlob = async (doc, opts) => new Blob([await agreementPdf(doc, opts)], { type: "application/pdf" });
