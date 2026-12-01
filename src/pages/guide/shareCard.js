/**
 * "Share my map": a 1080×1350 picture of the visitor's result — their commute
 * colour wash over the city, the metro, their offices, the best three areas
 * and how long each person rides — drawn on a canvas (no map tiles, so
 * nothing to fetch and nothing to license), plus a link that reopens it.
 */
import logoUrl from "../../assets/logo/moveazy-logo-mint-dark.png";
import { PERSON_COLORS, minutesLabel } from "../../lib/guide/plan";
import { chokeLoad, corridorLoad } from "../../lib/guide/engine";

const jamColor = (load) => (load >= 0.75 ? "#16A34A" : load >= 0.55 ? "#EAB308" : load >= 0.4 ? "#F97316" : "#DC2626");

const W = 1080;
const H = 1350;

function loadImage(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

/** → a PNG Blob. */
export async function drawShareCard({ cityLabel, heat, grid, metro, when, people, ranked, url, shapes, roads, chokes, hour = 9.5 }) {
  const cv = document.createElement("canvas");
  cv.width = W;
  cv.height = H;
  const g = cv.getContext("2d");
  const font = (w, s) => `${w} ${s}px Manrope, Inter, system-ui, sans-serif`;

  // Ground
  const bg = g.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, "#0B463D");
  bg.addColorStop(0.5, "#052723");
  bg.addColorStop(1, "#04211D");
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);

  g.fillStyle = "#5EEAD4";
  g.font = font(800, 26);
  g.fillText(`${cityLabel.toUpperCase()} RENTAL GUIDE`, 60, 92);
  g.fillStyle = "#F1F6F4";
  g.font = font(800, 58);
  g.fillText(people.length > 1 ? "Where we should live" : "Where I should live", 60, 162);
  g.fillStyle = "#A9C2BC";
  g.font = font(600, 28);
  g.fillText("Weekday office-hour commute, worked out by MovEazy", 60, 206);

  // Map panel: the city box, north up.
  const px = 60, py = 240, pw = W - 120, ph = 640;
  roundRect(g, px, py, pw, ph, 28);
  g.fillStyle = "#E8EEEC";
  g.fill();
  g.save();
  roundRect(g, px, py, pw, ph, 28);
  g.clip();
  if (grid) {
    // Frame the offices and the best areas (at least ~22 km across), not the whole grid.
    const pts = [...people.filter((p) => p.office).map((p) => [p.office.lat, p.office.lng]), ...(ranked || []).slice(0, 3).map((a) => [a.lat, a.lng])];
    let s0 = Math.min(...pts.map((p) => p[0])), n0 = Math.max(...pts.map((p) => p[0]));
    let w0 = Math.min(...pts.map((p) => p[1])), e0 = Math.max(...pts.map((p) => p[1]));
    if (!pts.length) { s0 = grid.s; n0 = grid.n; w0 = grid.w; e0 = grid.e; }
    const cLat = (s0 + n0) / 2, cLng = (w0 + e0) / 2;
    const k = Math.cos((cLat * Math.PI) / 180);
    let latSpan = Math.max(0.2, (n0 - s0) * 1.5);
    let lonSpan = Math.max(0.2 / k, (e0 - w0) * 1.5);
    // Match the panel's shape.
    if (lonSpan * k / latSpan < pw / ph) lonSpan = (latSpan * pw) / ph / k; else latSpan = (lonSpan * k * ph) / pw;
    const scale = ph / latSpan;
    const west = cLng - lonSpan / 2, north = cLat + latSpan / 2;
    const X = (lng) => px + (lng - west) * k * scale;
    const Y = (lat) => py + (north - lat) * scale;
    if (heat) {
      const img = await loadImage(heat);
      if (img) { g.imageSmoothingEnabled = true; g.drawImage(img, X(grid.w), Y(grid.n), (grid.e - grid.w) * k * scale, (grid.n - grid.s) * scale); }
    }
    // The office-hour jams at the hour on the clock.
    for (const r of roads || []) {
      if (r.off) continue;
      g.strokeStyle = jamColor(corridorLoad(r, hour));
      g.globalAlpha = 0.8;
      g.lineWidth = 5;
      g.lineCap = "round";
      for (const pts of shapes?.corridors?.[r.key] || []) {
        g.beginPath();
        pts.forEach(([lat, lng], i) => (i ? g.lineTo(X(lng), Y(lat)) : g.moveTo(X(lng), Y(lat))));
        g.stroke();
      }
    }
    g.globalAlpha = 1;
    for (const l of metro || []) {
      const open = l.status === "open" || (when && l.opens && l.opens <= when);
      g.strokeStyle = l.color;
      g.globalAlpha = open ? 0.95 : 0.5;
      g.lineWidth = open ? 6 : 4;
      g.setLineDash(open ? [] : [3, 10]);
      g.lineCap = "round";
      g.beginPath();
      l.stations.forEach(([, lat, lng], i) => (i ? g.lineTo(X(lng), Y(lat)) : g.moveTo(X(lng), Y(lat))));
      g.stroke();
    }
    g.setLineDash([]);
    g.globalAlpha = 1;
    for (const c of chokes || []) {
      if (chokeLoad(c, hour) < 0.5) continue;
      g.fillStyle = "#DC2626";
      g.beginPath(); g.arc(X(c.lng), Y(c.lat), 9, 0, Math.PI * 2); g.fill();
      g.strokeStyle = "#fff"; g.lineWidth = 3; g.stroke();
    }
    (ranked || []).slice(0, 3).forEach((a, i) => {
      g.fillStyle = "#04211D";
      g.beginPath(); g.arc(X(a.lng), Y(a.lat), 24, 0, Math.PI * 2); g.fill();
      g.strokeStyle = "#5EEAD4"; g.lineWidth = 4; g.stroke();
      g.fillStyle = "#5EEAD4"; g.font = font(800, 24); g.textAlign = "center";
      g.fillText(String(i + 1), X(a.lng), Y(a.lat) + 8);
      g.textAlign = "left";
      g.font = font(800, 24);
      g.lineWidth = 6; g.strokeStyle = "rgba(255,255,255,.9)"; g.strokeText(a.label, X(a.lng) + 32, Y(a.lat) + 8);
      g.fillStyle = "#04211D"; g.fillText(a.label, X(a.lng) + 32, Y(a.lat) + 8);
    });
    people.forEach((p, i) => {
      if (!p.office) return;
      const x = X(p.office.lng), y = Y(p.office.lat);
      g.fillStyle = PERSON_COLORS[i % PERSON_COLORS.length];
      g.beginPath(); g.arc(x, y, 20, 0, Math.PI * 2); g.fill();
      g.strokeStyle = "#fff"; g.lineWidth = 4; g.stroke();
      g.fillStyle = "#fff"; g.font = font(800, 20); g.textAlign = "center";
      g.fillText((p.label || "?")[0].toUpperCase(), x, y + 7);
      g.textAlign = "left";
    });
  }
  g.restore();

  // Best three
  let y = py + ph + 64;
  (ranked || []).slice(0, 3).forEach((a, i) => {
    g.fillStyle = "#5EEAD4";
    g.font = font(800, 34);
    g.fillText(`${i + 1}. ${a.label}`, 60, y);
    g.fillStyle = "#CFE3DE";
    g.font = font(600, 26);
    const line = a.mins.map((m, k) => `${people[k]?.label || "?"} ${minutesLabel(m.worst)}`).join("  ·  ");
    g.fillText(line.length > 64 ? `${line.slice(0, 63)}…` : line, 60, y + 38);
    y += 104;
  });

  // Footer
  const logo = await loadImage(logoUrl);
  if (logo) g.drawImage(logo, 60, H - 110, 211, 50);
  g.fillStyle = "#F1F6F4";
  g.font = font(800, 28);
  g.textAlign = "right";
  g.fillText("Make yours free:", W - 60, H - 92);
  g.fillStyle = "#5EEAD4";
  g.fillText(url.replace(/^https?:\/\//, "").replace(/#.*$/, ""), W - 60, H - 56);
  g.textAlign = "left";

  return new Promise((resolve) => cv.toBlob((b) => resolve(b), "image/png"));
}

/** Share the picture and link (phone share sheet), or download it and copy the link. → "shared" | "saved" | "". */
export async function shareCard(blob, { url, text }) {
  const file = blob ? new File([blob], "my-bangalore-commute-map.png", { type: "image/png" }) : null;
  try {
    if (file && navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], text: `${text} ${url}` });
      return "shared";
    }
  } catch (e) {
    if (e?.name === "AbortError") return "";
  }
  if (blob) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "my-bangalore-commute-map.png";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  try { await navigator.clipboard?.writeText(url); } catch { /* the picture still saved */ }
  return "saved";
}
