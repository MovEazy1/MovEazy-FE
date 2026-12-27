// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PhotoReview from "./PhotoReview";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const items = ["a", "b", "c"].map((key) => ({ key, src: `https://x/${key}.jpg`, isVideo: false }));
let root;

beforeEach(() => {
  // jsdom loads no images: every photo is 1200 × 900.
  vi.stubGlobal("Image", class { naturalWidth = 1200; naturalHeight = 900; set src(_) { this.onload?.(); } });
  Element.prototype.scrollTo = () => {};
});
afterEach(() => { act(() => root.unmount()); vi.unstubAllGlobals(); });

async function open(props) {
  const onConfirm = vi.fn();
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () => root.render(<PhotoReview items={items} onConfirm={onConfirm} onCancel={() => {}} {...props} />));
  const press = (text) => act(async () => [...document.querySelectorAll("button")].find((b) => b.textContent.includes(text) || b.ariaLabel === text || b.getAttribute("aria-label") === text).click());
  return { onConfirm, press };
}

describe("choosing the cover", () => {
  it("the second photo, made the cover, becomes the first photo", async () => {
    const { onConfirm, press } = await open();
    await press("Next photo");
    await press("Make this the cover");
    await press("Use this frame");
    await press("Publish");
    const { order, cover } = onConfirm.mock.calls[0][0];
    expect(order).toEqual(["b", "a", "c"]);
    expect(cover.key).toBe("b");
  });
  it("opens with the saved cover first, its frame kept", async () => {
    const crop = { cx: 0.4, cy: 0.6, zoom: 2 };
    const { onConfirm, press } = await open({ initialCover: { key: "c", crop } });
    await press("Publish");
    expect(onConfirm.mock.calls[0][0]).toEqual({ order: ["c", "a", "b"], cover: { key: "c", crop } });
  });
  it("the first photo is the cover when none is picked", async () => {
    const { onConfirm, press } = await open();
    await press("Publish");
    expect(onConfirm.mock.calls[0][0]).toMatchObject({ order: ["a", "b", "c"], cover: { key: "a" } });
  });
});
