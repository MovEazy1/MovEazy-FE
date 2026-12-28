/** A flat named after it was first shared kept its old "3 BHK in <area>" preview: the edge's copy. */
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const row = { property_id: "MZ-ABC123", title: "3 BHK in Harlur Road", area: "Harlur Road", flat_type: "3 BHK", rent: 57000, images: ["https://x.test/a.jpg"], status: "published" };
let now;
beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("VITE_SUPABASE_URL", "https://db.test");
  vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", "k");
  now = row;
  vi.stubGlobal("fetch", async () => new Response(JSON.stringify([now])));
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

const preview = async () => {
  const { default: handler } = await import("./p.js");
  const res = await handler(new Request("https://www.moveazy.co.in/api/p?listingId=BLR-HAR-00453", { headers: { "user-agent": "WhatsApp/2.23" } }));
  const html = await res.text();
  const tag = (p) => html.match(new RegExp(`property="${p}" content="([^"]*)"`))[1];
  return { title: tag("og:title"), image: tag("og:image"), cache: res.headers.get("cache-control") };
};

it("shows a new name at once, on a new picture address", async () => {
  const before = await preview();
  expect(before.title).toBe("3 BHK in Harlur Road — ₹57,000");
  expect((await preview()).image).toBe(before.image);
  now = { ...row, title: "3 BHK in SJR Bluewaters" };
  const after = await preview();
  expect(after.title).toBe("3 BHK in SJR Bluewaters — ₹57,000");
  expect(after.image).not.toBe(before.image);
  expect(after.cache).toContain("no-store");
});
it("a new rent or photo changes the picture address too", async () => {
  const { image } = await preview();
  now = { ...row, rent: 55000 };
  expect((await preview()).image).not.toBe(image);
  now = { ...row, images: ["https://x.test/b.jpg"] };
  expect((await preview()).image).not.toBe(image);
});
