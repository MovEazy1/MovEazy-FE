/**
 * Photos for flats uploaded with only a video, before the upload forms picked
 * them (lib/videoSnapshots.js). Super admin only; runs in this browser, two
 * flats at a time. Each flat is read again just before saving, so one that has
 * gained a photo meanwhile is left alone. Running it again does only what's left.
 */
import { flatCode } from "../../lib/flatCodes";
import { useRef, useState } from "react";
import { supabase, isSupabaseConfigured } from "../../lib/supabase";
import { uploadInventoryPhotos } from "../../lib/inventory";
import { isVideoUrl, orderListingMedia, splitMedia } from "../../lib/listingMedia";
import { captureSnapshots } from "../../lib/videoSnapshots";
import { Btn, C } from "./crmUi";

const AT_ONCE = 2;
const videoOnly = (l) => {
  const { photos, videos } = splitMedia(l.images ?? []);
  return videos.length > 0 && !photos.length && (!l.cover_image_url || isVideoUrl(l.cover_image_url));
};
const read = () => supabase.rpc("inventory_full").select("property_id,images,cover_image_url");

async function addStills(l) {
  let files = [];
  for (const url of splitMedia(l.images).videos) {
    files = await captureSnapshots(url, { maxMs: 90_000 }); // no one is waiting on a form here
    if (files.length) break;
  }
  if (!files.length) throw new Error("the video couldn't be read");
  let why = "";
  const urls = await uploadInventoryPhotos(files, l.property_id, null, (_f, msg) => { why = msg; });
  if (!urls.length) throw new Error(why || "the photos didn't upload");
  const { data: now, error: readErr } = await read().eq("property_id", l.property_id).maybeSingle();
  if (readErr) throw readErr;
  if (!now || !videoOnly(now)) return 0;
  const { data, error } = await supabase.from("inventory")
    .update({ images: orderListingMedia([...urls, ...now.images]), cover_image_url: urls[0] })
    .eq("property_id", l.property_id).select("property_id");
  if (error) throw error;
  if (!data?.length) throw new Error("not allowed to save this flat");
  return urls.length;
}

export default function CrmVideoStills() {
  const [s, setS] = useState({ phase: "idle", total: 0, done: [], failed: [], msg: "" });
  const stop = useRef(false);

  const run = async (limit) => {
    if (!isSupabaseConfigured || !supabase) return;
    stop.current = false;
    setS({ phase: "running", total: 0, done: [], failed: [], msg: "Finding flats…" });
    const { data, error } = await read();
    if (error) { setS((c) => ({ ...c, phase: "idle", msg: error.message })); return; }
    const all = (data ?? []).filter(videoOnly);
    const list = all.slice(0, limit);
    setS((c) => ({ ...c, total: list.length, msg: `${all.length} with only a video` }));
    let next = 0;
    const worker = async () => {
      while (!stop.current && next < list.length) {
        const l = list[next++];
        try {
          const n = await addStills(l);
          setS((c) => ({ ...c, done: [...c.done, `${flatCode(l.property_id)} (${n})`] }));
        } catch (e) {
          setS((c) => ({ ...c, failed: [...c.failed, `${flatCode(l.property_id)}: ${e?.message || "failed"}`] }));
        }
      }
    };
    await Promise.all(Array.from({ length: AT_ONCE }, worker));
    setS((c) => ({ ...c, phase: stop.current ? "stopped" : "finished" }));
  };

  return (
    <div style={{ borderTop: `1px solid ${C.line}`, paddingTop: 18 }}>
      <h2 style={{ fontSize: 16, fontWeight: 800, margin: "0 0 6px" }}>Photos for flats with only a video</h2>
      <p style={{ color: C.textDim, fontSize: 13, margin: "0 0 10px", maxWidth: "70ch", lineHeight: 1.6 }}>
        New uploads get up to four photos from their video by themselves. This does the same for flats already in the
        CRM that have a video and no photo. Videos and real photos are never changed. Keep this tab open while it runs.
      </p>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        {s.phase === "running"
          ? <Btn sm onClick={() => { stop.current = true; }}>Stop</Btn>
          : <>
            <Btn sm onClick={() => run(3)}>Try 3 flats</Btn>
            <Btn sm variant="primary" onClick={() => run(Infinity)}>Do all</Btn>
          </>}
        <span className="crm-num" role="status" style={{ fontSize: 12.5 }}>
          {s.msg}{s.total > 0 && ` · ${s.done.length + s.failed.length} / ${s.total} · ${s.failed.length} failed`}
          {s.phase === "finished" || s.phase === "stopped" ? ` · ${s.phase}` : ""}
        </span>
      </div>
      {s.done.length > 0 && <p className="crm-mute" style={{ fontSize: 12, margin: "8px 0 0" }}>Done (photos added): {s.done.join(", ")}</p>}
      {s.failed.length > 0 && <p style={{ fontSize: 12, margin: "8px 0 0", color: C.textDim }}>Not done: {s.failed.join(" · ")}</p>}
    </div>
  );
}
