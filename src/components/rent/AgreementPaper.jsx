/** The agreement on screen: the same blocks as its PDF (lib/agreementDoc.js), as a sheet of paper. */
import { useMemo, useState } from "react";
import { buildAgreement, pdfName } from "../../lib/agreementDoc";

const CSS = `
.ap{background:#fff;color:#111;border:1px solid #e5e7eb;border-radius:6px;box-shadow:0 8px 28px rgba(17,24,39,.08);padding:clamp(20px,5vw,52px);
  font:400 clamp(13.5px,2.1vw,15px)/1.5 Arial,Helvetica,sans-serif;overflow-wrap:anywhere}
.ap p,.ap h2,.ap h3{margin:0 0 12px}.ap .tight{margin-bottom:0}
.ap h2{text-align:center;font-size:1.18em}.ap h3{font-size:1.12em;margin-bottom:6px}
.ap .item{display:flex;gap:22px}
.ap .sign{display:flex;justify-content:space-between;align-items:flex-end;margin-top:54px;font-weight:700;gap:20px}
.ap .sign span:last-child{text-align:center}.ap .sign em{display:block;font-style:normal;text-decoration:underline}`;

const Runs = ({ runs }) => runs.map((r, i) => (r.b ? <b key={i} style={r.u ? { textDecoration: "underline" } : undefined}>{r.t}</b> : <span key={i}>{r.t}</span>));

export default function AgreementPaper({ doc }) {
  const blocks = useMemo(() => buildAgreement(doc), [doc]);
  return (
    <article className="ap" aria-label="Rental agreement">
      <style>{CSS}</style>
      {blocks.map((x, i) => {
        if (x.k === "sign") return <div key={i} className="sign"><span>{x.no}.</span><span>{x.name}<em>{x.role}</em></span></div>;
        if (x.k === "title" || x.k === "h") return <h2 key={i}><Runs runs={x.runs} /></h2>;
        if (x.k === "sub") return <h3 key={i}><Runs runs={x.runs} /></h3>;
        if (x.k === "item") return <p key={i} className={`item${x.tight ? " tight" : ""}`}><span>{x.no}.</span><span><Runs runs={x.runs} /></span></p>;
        return <p key={i} className={x.tight ? "tight" : undefined}><Runs runs={x.runs} /></p>;
      })}
    </article>
  );
}

/** Download, or open for printing (print: true). The PDF maker loads on the tap. */
export function usePdf(doc) {
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const make = async ({ print = false, stampSpace = false } = {}) => {
    if (busy) return;
    setError("");
    setBusy(print ? "print" : "save");
    // The tab has to open with the tap itself, or the browser blocks it.
    const tab = print ? window.open("", "_blank") : null;
    try {
      const { pdfBlob } = await import("../../lib/agreementPdf");
      const url = URL.createObjectURL(await pdfBlob(doc, { stampSpace }));
      if (tab) tab.location.href = url;
      else {
        const a = document.createElement("a");
        a.href = url;
        a.download = pdfName(doc);
        document.body.appendChild(a);
        a.click();
        a.remove();
      }
      setTimeout(() => URL.revokeObjectURL(url), 300000);
    } catch {
      tab?.close();
      setError("The PDF couldn't be made. Check your internet and try again.");
    } finally { setBusy(""); }
  };
  return { make, busy, error };
}
