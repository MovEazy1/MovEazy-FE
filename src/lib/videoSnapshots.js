/**
 * Stills for a listing that has a video and no photos.
 *
 * The browser steps through the video (the file just picked, or one already in
 * storage), scores a dozen moments, and keeps up to four that are bright,
 * sharp and different from each other. They are ordinary listing photos after
 * that — cards, the CRM and the WhatsApp collage need nothing special — told
 * apart only by their name, `vsnap-<n>.jpg`, so they can leave when real
 * photos arrive. (Not "video-…": two older pages take any address containing
 * that word for a video.)
 *
 * Never throws and never takes long: a video this browser can't read gives no
 * stills, and the listing goes ahead without them.
 */
import { MAIN_MAX, fitWithin } from "./imageShrink";

export const SNAP_COUNT = 4;
const CANDIDATES = 12;
const DARK = 28;       // mean brightness (0–255) under which a frame is "dark"
const BRIGHT = 110;    // and over which it is fully lit
const FLAT = 5;        // brightness spread under which a frame is a blank wall / fade
const ALIKE = 9;       // mean difference under which two frames are the same view
const GRID = 16;       // frames are compared as GRID × GRID greys

const SNAP_NAME = /(?:^|[-/])vsnap-\d+\.jpg(?:[?#]|$)/i;
export const isSnapshotUrl = (url) => SNAP_NAME.test(String(url || ""));
export const isSnapshotFile = (file) => SNAP_NAME.test(String(file?.name || ""));

/** The moments to look at, clear of the first and last shaky second or so. */
export function candidateTimes(seconds, count = CANDIDATES) {
  const d = Number(seconds);
  if (!Number.isFinite(d) || d <= 0) return [0];
  return Array.from({ length: count }, (_, i) => d * (0.04 + (0.92 * i) / Math.max(1, count - 1)));
}

/** { mean, spread, sharp, grey } of a GRID × GRID frame's RGBA pixels. */
export function measureFrame(rgba, size = GRID) {
  const n = size * size;
  const grey = new Array(n);
  let mean = 0;
  for (let i = 0; i < n; i += 1) {
    grey[i] = rgba[i * 4] * 0.299 + rgba[i * 4 + 1] * 0.587 + rgba[i * 4 + 2] * 0.114;
    mean += grey[i] / n;
  }
  let spread = 0;
  let sharp = 0;
  for (let i = 0; i < n; i += 1) {
    spread += Math.abs(grey[i] - mean) / n;
    if ((i + 1) % size) sharp += Math.abs(grey[i] - grey[i + 1]) / n;
  }
  return { mean, spread, sharp, grey };
}

const difference = (a, b) => a.grey.reduce((sum, g, i) => sum + Math.abs(g - b.grey[i]), 0) / a.grey.length;

/**
 * Up to `count` frames: the clearest, best-lit one first — it is the cover —
 * then others as unlike those already chosen as possible, in the video's order. Dark or blank frames are used only when
 * there is nothing better, and then just one — a single dim still beats an
 * empty box. A frame with nothing in it at all (undecoded: pure black) never is.
 */
export function pickDistinct(frames = [], count = SNAP_COUNT) {
  const real = frames.filter((f) => f.spread > 0.5);
  const good = real.filter((f) => f.mean >= DARK && f.spread >= FLAT);
  if (!good.length) return real.sort((a, b) => b.spread - a.spread).slice(0, 1);
  const top = Math.max(...good.map((f) => f.sharp)) || 1;
  const quality = (f) => (0.5 + (0.5 * f.sharp) / top) * Math.min(1, f.mean / BRIGHT);
  const chosen = [good.reduce((a, b) => (quality(b) > quality(a) ? b : a))];
  while (chosen.length < count) {
    let best = null;
    let bestScore = 0;
    for (const f of good) {
      if (chosen.includes(f)) continue;
      const apart = Math.min(...chosen.map((c) => difference(c, f)));
      if (apart < ALIKE) continue;
      const score = apart * quality(f);
      if (score > bestScore) { best = f; bestScore = score; }
    }
    if (!best) break;
    chosen.push(best);
  }
  return [chosen[0], ...chosen.slice(1).sort((a, b) => a.time - b.time)];
}

/** Resolves true when `name` fires on `el`, false on an error or after `ms`. */
const once = (el, name, ms) => new Promise((resolve) => {
  let timer = 0;
  const finish = (ok) => {
    clearTimeout(timer);
    el.removeEventListener(name, yes);
    el.removeEventListener("error", no);
    resolve(ok);
  };
  const yes = () => finish(true);
  const no = () => finish(false);
  el.addEventListener(name, yes);
  el.addEventListener("error", no);
  timer = setTimeout(no, Math.max(0, ms));
});

/**
 * Up to four stills from a video File, or the address of one in our storage,
 * as JPEG Files. [] when it can't be read. After `maxMs` it makes do with the
 * moments seen so far.
 */
export async function captureSnapshots(source, { count = SNAP_COUNT, maxMs = 12_000 } = {}) {
  if (!source || typeof document === "undefined") return [];
  const until = Date.now() + maxMs;
  const left = () => until - Date.now();
  const isUrl = typeof source === "string";
  const local = !isUrl || source.startsWith("blob:");
  const src = isUrl ? source : URL.createObjectURL(source);
  const video = document.createElement("video");
  try {
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    if (!local) video.crossOrigin = "anonymous"; // or the canvas may not be read back
    const ready = once(video, "loadeddata", left());
    video.src = src;
    video.load();
    // iPhones hold back the first frame until the video has been played.
    video.play()?.then(() => video.pause(), () => {});
    if (!(await ready) || !video.videoWidth) return [];
    video.pause();
    if (!Number.isFinite(video.duration)) { // a browser-recorded clip learns its length at the end
      const end = once(video, "seeked", Math.min(3000, left()));
      video.currentTime = 1e7;
      await end;
    }

    const { width, height } = fitWithin(video.videoWidth, video.videoHeight, MAIN_MAX);
    const full = document.createElement("canvas");
    full.width = width;
    full.height = height;
    const fullCtx = full.getContext("2d");
    const small = document.createElement("canvas");
    small.width = GRID;
    small.height = GRID;
    const smallCtx = small.getContext("2d", { willReadFrequently: true });
    smallCtx.imageSmoothingQuality = "high";

    const frames = [];
    for (const time of candidateTimes(video.duration)) {
      if (left() <= 0) break;
      const seeked = once(video, "seeked", left());
      video.currentTime = time;
      if (!(await seeked)) break;
      await new Promise((r) => { setTimeout(r, 40); }); // some phones announce the seek a beat before the picture
      fullCtx.drawImage(video, 0, 0, width, height);
      smallCtx.drawImage(full, 0, 0, GRID, GRID);
      const m = measureFrame(smallCtx.getImageData(0, 0, GRID, GRID).data);
      const blob = await new Promise((r) => { full.toBlob(r, "image/jpeg", 0.85); });
      if (blob) frames.push({ ...m, time, blob });
    }
    return pickDistinct(frames, count).map((f, i) => new File([f.blob], `vsnap-${i + 1}.jpg`, { type: "image/jpeg" }));
  } catch {
    return [];
  } finally {
    video.removeAttribute("src");
    video.load();
    if (!isUrl) URL.revokeObjectURL(src);
  }
}

/**
 * What a form's media needs: { drop: [keys], video }. `items` are
 * { key, src, file, isVideo }; `tried` the keys of videos already looked at.
 *
 * Real photos send the stills away. Stills whose video has been swapped for
 * another go too. A video with neither photos nor stills wants some.
 */
export function planSnapshots(items = [], tried = new Set()) {
  const videos = items.filter((m) => m.isVideo);
  const isSnap = (m) => !m.isVideo && (m.file ? isSnapshotFile(m.file) : isSnapshotUrl(m.src));
  const snaps = items.filter(isSnap);
  const realPhotos = items.some((m) => !m.isVideo && !isSnap(m));
  if (realPhotos) return { drop: snaps.map((m) => m.key), video: null, realPhotos };
  const orphaned = snaps.filter((m) => videos.length && (m.file
    ? !videos.some((v) => v.key === m.file.snapFrom)
    : videos.every((v) => v.file)));
  if (orphaned.length) return { drop: orphaned.map((m) => m.key), video: null, realPhotos };
  return { drop: [], video: snaps.length ? null : videos.find((v) => !tried.has(v.key)) ?? null, realPhotos };
}

/** Saved media addresses without the stills, once there is a real photo among them. */
export function withoutStaleSnapshots(urls = [], isVideo = () => false) {
  return urls.some((u) => !isVideo(u) && !isSnapshotUrl(u)) ? urls.filter((u) => !isSnapshotUrl(u)) : urls;
}
