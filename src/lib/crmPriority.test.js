import { describe, expect, it, vi } from "vitest";

vi.mock("./supabase", () => ({ isSupabaseConfigured: false, supabase: null }));
const { flatPool, followUp, lastSignal, poolOf, scorecard, suggestions } = await import("./crmPriority");

const NOW = new Date("2026-10-15T10:00:00").getTime();
const hAgo = (h) => new Date(NOW - h * 3600000).toISOString();
const dAgo = (d) => hAgo(d * 24);
const ids = (...x) => new Set(x);

describe("pools", () => {
  it("reads the pool from a flat type, 4+ as one pool", () => {
    expect(["1 BHK", "2BHK", "3 bhk", "4 BHK", "5 BHK", "4+ BHK", "1 RK", "Villa", ""].map(poolOf))
      .toEqual(["1", "2", "3", "4", "4", "4", null, null, null]);
    expect(flatPool({ flat_type: "", bedrooms: 2 })).toBe("2");
  });
});

describe("follow-ups", () => {
  it("uses their follow-up date when set", () => {
    expect(followUp({ next_follow_up_at: hAgo(-2) }, 0, NOW).due).toBe(true);
    expect(followUp({ next_follow_up_at: dAgo(-2) }, 0, NOW).due).toBe(false);
    expect(followUp({ next_follow_up_at: dAgo(2) }, 0, NOW)).toMatchObject({ due: true, overdue: true });
  });
  it("otherwise, every 2 days since we last reached them", () => {
    expect(followUp({}, 0, NOW)).toMatchObject({ due: true, why: "Never contacted" });
    expect(followUp({}, new Date(dAgo(1)).getTime(), NOW).due).toBe(false);
    expect(followUp({}, new Date(dAgo(2)).getTime(), NOW)).toMatchObject({ due: true, overdue: false });
    expect(followUp({}, new Date(dAgo(4)).getTime(), NOW)).toMatchObject({ due: true, overdue: true });
  });
});

describe("signals", () => {
  const shortlists = [{ client_id: "c1", status: "liked", reacted_at: hAgo(5), opened_at: hAgo(6) }];
  const touches = [{ client_id: "c1", actor_email: "", type: "visit", created_at: hAgo(10) }, { client_id: "c1", actor_email: "a@x", type: "call", created_at: hAgo(1) }];
  it("takes their latest own move, never ours", () => {
    expect(lastSignal("c1", { shortlists, touches })).toEqual({ at: new Date(hAgo(5)).getTime(), label: "Liked a flat" });
    expect(lastSignal("c2", { shortlists, touches })).toBe(null);
  });
});

it("scores today per agent", () => {
  const touches = [
    { client_id: "c1", actor_email: "a@x", type: "call", created_at: hAgo(1) },
    { client_id: "c1", actor_email: "a@x", type: "whatsapp", created_at: hAgo(2) },
    { client_id: "c2", actor_email: "a@x", type: "note", created_at: hAgo(1) },
    { client_id: "c3", actor_email: "b@x", type: "call", created_at: dAgo(1.5) },
  ];
  const shortlists = [{ client_id: "c1", shared_by: "a@x", shared_at: hAgo(1) }, { client_id: "c1", shared_by: "a@x", shared_at: hAgo(1) }];
  const clients = [{ id: "c9", status: "closed_by_us", closed_at: hAgo(3) }];
  expect(scorecard({ touches, shortlists, clients, priorityIds: ids("c1"), now: NOW }))
    .toEqual({ agents: [{ who: "a@x", contacted: 1, priority: 1, lists: 1 }], closures: 1 });
});

it("suggests hot, active or soon-moving clients not in Priority yet", () => {
  const clients = [
    { id: "c1", phone: "9845012345", temperature: "fire" },
    { id: "c2", phone: "9845012346" },
    { id: "c3", phone: "9845012347", status: "closed_by_us", temperature: "fire" },
    { id: "c4", phone: "", temperature: "hot" },
    { id: "c5", phone: "9845012348", temperature: "hot" },
  ];
  const out = suggestions({
    clients, priorityIds: ids("c5"), now: NOW,
    signalOf: (id) => (id === "c2" ? { at: new Date(hAgo(5)).getTime(), label: "Liked a flat" } : null),
    moveInOf: () => null,
  });
  expect(out.map((x) => [x.c.id, x.why])).toEqual([["c1", ["On fire"]], ["c2", ["Liked a flat"]]]);
});
