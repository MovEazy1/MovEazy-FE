/**
 * Keeps an upload form's stills right (lib/videoSnapshots.js): a video with no
 * photos gets up to four, and they leave when a real photo is added. Stills
 * the poster removes stay removed.
 *
 *   items   [{ key, src, file, isVideo }] — memoised; the form's media
 *   onAdd   (files) => put these stills in front
 *   onDrop  (keys)  => take these out
 *
 * Returns true while it is picking (12 seconds at most).
 */
import { useEffect, useRef, useState } from "react";
import { captureSnapshots, planSnapshots } from "../lib/videoSnapshots";

export default function useVideoSnapshots({ items, onAdd, onDrop }) {
  const [busy, setBusy] = useState(false);
  const tried = useRef(new Set());
  const alive = useRef(true);
  const latest = useRef(null);
  latest.current = { items, onAdd, onDrop };

  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);

  useEffect(() => {
    if (busy) return;
    const { drop, video, realPhotos } = planSnapshots(items, tried.current);
    if (realPhotos) tried.current.clear(); // if those photos go again, the video may be asked again
    if (drop.length) { latest.current.onDrop(drop); return; }
    if (!video) return;
    tried.current.add(video.key);
    setBusy(true);
    captureSnapshots(video.file || video.src).then((files) => {
      if (!alive.current) return;
      const now = latest.current.items;
      // Photos may have been added, or the video removed, while it was looking.
      const wanted = now.some((m) => m.key === video.key) && now.every((m) => m.isVideo);
      if (files.length && wanted) {
        for (const f of files) f.snapFrom = video.key;
        for (const m of now) tried.current.add(m.key);
        latest.current.onAdd(files);
      }
      setBusy(false);
    });
  }, [items, busy]);

  return busy;
}
