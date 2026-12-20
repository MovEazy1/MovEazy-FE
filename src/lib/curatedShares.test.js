// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
vi.mock("./supabase", () => ({ isSupabaseConfigured: true, supabase: { rpc: vi.fn() }, keepaliveRpc: (...a) => rpc(...a) }));
vi.mock("./tenantViews", () => ({ linkVisitor: () => {} }));
vi.mock("./metaPixel", () => ({ trackPixel: () => {} }));
vi.mock("./crmSettings", () => ({ generateShareToken: () => "t" }));
const early = {};
vi.mock("./pageData", () => ({ takePageData: () => early.data }));
const { answerCurated, flushCuratedAnswers, keepPickedSlot, openCuratedShare, takePickedSlot } = await import("./curatedShares");

const T = "mztoken0000000001";
const waiting = () => JSON.parse(localStorage.getItem("mz_curated_pending") || "{}")[T] || {};

beforeEach(() => { vi.useFakeTimers(); localStorage.clear(); sessionStorage.clear(); rpc.mockReset(); });
afterEach(() => { vi.useRealTimers(); });

describe("an answer on a curated list", () => {
  it("is kept until the server has it", async () => {
    rpc.mockResolvedValue({ ok: true });
    const p = answerCurated(T, "MZ-1", "like");
    expect(waiting()).toEqual({ "MZ-1": "like" });
    expect(await p).toBe(true);
    expect(rpc).toHaveBeenCalledWith("curated_share_react", { token: T, p_property_id: "MZ-1", p_reaction: "like" });
    expect(waiting()).toEqual({});
  });
  it("is tried again after a failure, by itself", async () => {
    rpc.mockRejectedValueOnce(new Error("offline")).mockResolvedValue({ ok: true });
    expect(await answerCurated(T, "MZ-1", "dislike")).toBe(false);
    expect(waiting()).toEqual({ "MZ-1": "dislike" });
    await vi.advanceTimersByTimeAsync(1600);
    expect(waiting()).toEqual({});
    expect(rpc).toHaveBeenCalledTimes(2);
  });
  it("still counts when the link is opened again before it was saved", async () => {
    rpc.mockRejectedValue(new Error("offline"));
    await answerCurated(T, "MZ-1", "dislike");
    early.data = { open: { ok: true, property_ids: ["MZ-1", "MZ-2"], reactions: { "MZ-2": "liked" }, visits: null } };
    const s = await openCuratedShare(T);
    expect(s.reactions).toEqual({ "MZ-1": "disliked", "MZ-2": "liked" });
    expect(s.visits).toEqual({});
  });
  it("a changed mind while the first is on its way: the last one is what stands", async () => {
    let release;
    rpc.mockImplementationOnce(() => new Promise((r) => { release = r; })).mockResolvedValue({ ok: true });
    const a = answerCurated(T, "MZ-1", "like");
    const b = answerCurated(T, "MZ-1", "dislike");
    release({ ok: true });
    await Promise.all([a, b]);
    expect(rpc.mock.calls.at(-1)[1].p_reaction).toBe("dislike");
    expect(waiting()).toEqual({});
  });
  it("a flat the server refuses doesn't hold up the rest", async () => {
    rpc.mockResolvedValueOnce({ ok: false }).mockResolvedValue({ ok: true });
    await Promise.all([answerCurated(T, "MZ-X", "like"), answerCurated(T, "MZ-2", "like")]);
    expect(await flushCuratedAnswers(T)).toBe(true);
    expect(waiting()).toEqual({});
  });
});

describe("the time picked before signing in", () => {
  it("comes back once, for its own list, within half an hour", () => {
    keepPickedSlot(T, "MZ-1", "2026-12-22T05:30:00Z");
    expect(takePickedSlot("another-token")).toBeNull();
    expect(takePickedSlot(T)).toMatchObject({ propertyId: "MZ-1", slotAt: "2026-12-22T05:30:00Z" });
    expect(takePickedSlot(T)).toBeNull();
    keepPickedSlot(T, "MZ-1", "x");
    vi.advanceTimersByTime(31 * 60 * 1000);
    expect(takePickedSlot(T)).toBeNull();
  });
});
