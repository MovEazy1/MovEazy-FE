import { describe, expect, it } from "vitest";
import { candidateTimes, isSnapshotUrl, measureFrame, pickDistinct, planSnapshots, withoutStaleSnapshots } from "./videoSnapshots";
import { isVideoUrl } from "./listingMedia";

const frame = (time, fn) => {
  const px = new Uint8ClampedArray(16 * 16 * 4);
  for (let i = 0; i < 256; i += 1) { const v = fn(i % 16, Math.floor(i / 16)); px.set([v, v, v, 255], i * 4); }
  return { time, ...measureFrame(px) };
};
const leftLit = (t) => frame(t, (x) => (x < 8 ? 220 : 60));
const rightLit = (t) => frame(t, (x) => (x < 8 ? 60 : 220));
const topLit = (t) => frame(t, (_, y) => (y < 8 ? 220 : 60));
const bottomLit = (t) => frame(t, (_, y) => (y < 8 ? 60 : 220));
const checks = (t) => frame(t, (x, y) => ((x + y) % 2 ? 200 : 80));
const black = (t) => frame(t, () => 0);
const dim = (t) => frame(t, (x) => x);

describe("picking frames", () => {
  it("keeps four different views: the clearest as cover, the rest in the video's order", () => {
    const got = pickDistinct([leftLit(1), leftLit(2), rightLit(3), topLit(4), topLit(5), bottomLit(6), checks(7)]);
    expect(got).toHaveLength(4);
    expect(got[0].time).toBe(7);
    const rest = got.slice(1).map((f) => f.time);
    expect(rest).toEqual([...rest].sort((a, b) => a - b));
  });
  it("gives fewer rather than repeat one view", () => {
    expect(pickDistinct([leftLit(1), leftLit(2), leftLit(3), rightLit(4)])).toHaveLength(2);
  });
  it("skips dark frames, but uses one when that is all there is", () => {
    expect(pickDistinct([black(0), dim(1), leftLit(2)]).map((f) => f.time)).toEqual([2]);
    expect(pickDistinct([black(0), dim(1), dim(2)])).toHaveLength(1);
  });
  it("never uses an undecoded black frame", () => expect(pickDistinct([black(0), black(1)])).toEqual([]));
  it("looks inside the video only", () => {
    const t = candidateTimes(60);
    expect(t).toHaveLength(12);
    expect(Math.min(...t)).toBeGreaterThan(0);
    expect(Math.max(...t)).toBeLessThan(60);
    expect(candidateTimes(Infinity)).toEqual([0]);
  });
});

describe("which stills a form needs", () => {
  const vid = (key, file) => ({ key, src: `${key}.mp4`, isVideo: true, file });
  const snapUrl = "https://x/inventory/MZ-1/17-vsnap-1.jpg";
  const snap = { key: snapUrl, src: snapUrl, isVideo: false };
  const fresh = { key: "s", src: "blob:s", isVideo: false, file: { name: "vsnap-1.jpg", snapFrom: "a" } };
  const photo = { key: "p", src: "https://x/inventory/MZ-1/p.jpg", isVideo: false };

  it("asks for a lone video's, once", () => {
    expect(planSnapshots([vid("a")]).video.key).toBe("a");
    expect(planSnapshots([vid("a")], new Set(["a"])).video).toBeNull();
    expect(planSnapshots([vid("a"), snap]).video).toBeNull();
  });
  it("drops them for a real photo, and never drops the photo", () => {
    expect(planSnapshots([snap, photo, vid("a")]).drop).toEqual([snapUrl]);
    expect(planSnapshots([photo, vid("a")])).toMatchObject({ drop: [], video: null });
  });
  it("drops them when the video is swapped, not when it is just removed", () => {
    expect(planSnapshots([snap, vid("b", {})]).drop).toEqual([snapUrl]);
    expect(planSnapshots([fresh, vid("b", {})]).drop).toEqual(["s"]);
    expect(planSnapshots([fresh, vid("a", {})]).drop).toEqual([]);
    expect(planSnapshots([snap]).drop).toEqual([]);
  });
  it("does the same for saved addresses", () => {
    expect(withoutStaleSnapshots([snapUrl, "v.mp4"], isVideoUrl)).toEqual([snapUrl, "v.mp4"]);
    expect(withoutStaleSnapshots([snapUrl, "v.mp4", "p.jpg"], isVideoUrl)).toEqual(["v.mp4", "p.jpg"]);
  });
  it("has a name no page mistakes for a video", () => {
    expect(isSnapshotUrl(snapUrl)).toBe(true);
    expect(snapUrl.includes("video")).toBe(false);
  });
});
