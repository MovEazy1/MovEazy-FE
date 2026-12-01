/**
 * The commute engine's worker, started on first use (choosing who's moving,
 * or a shared plan opening) so a visitor who only reads the tips never
 * downloads the road network.
 */
import { useCallback, useEffect, useRef, useState } from "react";

export function useGuideEngine({ city, base, overrides, areas }) {
  const worker = useRef(null);
  const pending = useRef(new Map());
  const seq = useRef(0);
  const [grid, setGrid] = useState(null);
  const [failed, setFailed] = useState("");

  const stop = () => {
    worker.current?.terminate();
    worker.current = null;
    for (const p of pending.current.values()) p.reject(new Error("Stopped."));
    pending.current.clear();
  };

  const start = useCallback(() => {
    if (worker.current || !base || typeof Worker === "undefined") return Boolean(worker.current);
    try {
      const w = new Worker(new URL("../../lib/guide/guide.worker.js", import.meta.url), { type: "module" });
      w.onmessage = (e) => {
        const m = e.data || {};
        if (m.type === "ready") { setGrid(m.grid); return; }
        const p = pending.current.get(m.id);
        if (!p) { if (m.type === "error") setFailed(m.message); return; }
        pending.current.delete(m.id);
        if (m.type === "error") p.reject(new Error(m.message));
        else p.resolve(m);
      };
      w.onerror = () => setFailed("The commute finder couldn't start. Please reload the page.");
      w.postMessage({ type: "init", city, base, overrides: overrides || {}, areas });
      worker.current = w;
      return true;
    } catch {
      setFailed("This browser can't run the commute finder.");
      return false;
    }
  }, [city, base, overrides, areas]);

  // A new city or new team settings: start again (lazily) with them.
  useEffect(() => () => { stop(); setGrid(null); }, [city, base, overrides, areas]);

  const compute = useCallback((people, when, split) => {
    if (!start()) return Promise.reject(new Error("The commute finder isn't available here."));
    const id = ++seq.current;
    return new Promise((resolve, reject) => {
      pending.current.set(id, { resolve, reject });
      worker.current.postMessage({ type: "compute", id, people, when, split });
    });
  }, [start]);

  return { grid, start, compute, failed };
}

/**
 * The map's colour wash for a result: each cell by how far over their limit
 * the worst-off person would be. → a PNG data URL (north up) or "".
 */
export function heatImage(grid, cells, limits) {
  if (!grid || !cells?.length || typeof document === "undefined") return "";
  const { rows, cols } = grid;
  const cv = document.createElement("canvas");
  cv.width = cols;
  cv.height = rows;
  const g = cv.getContext("2d");
  const img = g.createImageData(cols, rows);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      let s = 0;
      for (let k = 0; k < cells.length; k++) s = Math.max(s, cells[k][i] / Math.max(5, limits[k] || 45));
      let rgba = null;
      if (s <= 0.75) rgba = [16, 185, 129, 150];
      else if (s <= 1) rgba = [132, 204, 22, 140];
      else if (s <= 1.25) rgba = [245, 158, 11, 125];
      else if (s <= 1.6) rgba = [249, 115, 22, 95];
      else if (s <= 2.2) rgba = [239, 68, 68, 60];
      if (!rgba) continue;
      const o = ((rows - 1 - r) * cols + c) * 4; // row 0 is the south edge
      img.data[o] = rgba[0]; img.data[o + 1] = rgba[1]; img.data[o + 2] = rgba[2]; img.data[o + 3] = rgba[3];
    }
  }
  g.putImageData(img, 0, 0);
  return cv.toDataURL("image/png");
}
