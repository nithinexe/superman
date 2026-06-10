import { describe, expect, it } from "vitest";
import { DEFAULT_CONFIG } from "../src/core/config.js";
import { openDatabase, type DB } from "../src/core/db.js";
import { remember } from "../src/core/memory.js";
import { scoreMemory, search } from "../src/core/search.js";
import type { MemoryRecord } from "../src/core/types.js";

function freshDb() {
  return openDatabase(":memory:");
}

function setFields(db: DB, id: number, fields: Partial<MemoryRecord>) {
  const keys = Object.keys(fields);
  const sets = keys.map((k) => `${k} = @${k}`).join(", ");
  db.prepare(`UPDATE memories SET ${sets} WHERE id = @id`).run({ ...fields, id });
}

const NOW = Date.parse("2026-06-09T00:00:00Z");

describe("scoreMemory", () => {
  const base: MemoryRecord = {
    id: 1,
    type: "fact",
    text: "x",
    project: null,
    confidence: 0.6,
    freshness: "current",
    status: "active",
    pinned: 0,
    superseded_by: null,
    created_at: "2026-06-09T00:00:00Z",
    updated_at: "2026-06-09T00:00:00Z",
  };
  const opts = { weights: DEFAULT_CONFIG.ranking, halfLifeDays: 30, now: NOW };

  it("penalizes disputed memories", () => {
    const active = scoreMemory(base, 1, opts).score;
    const disputed = scoreMemory({ ...base, status: "disputed" }, 1, opts).score;
    expect(disputed).toBeLessThan(active);
    expect(active - disputed).toBeCloseTo(DEFAULT_CONFIG.ranking.disputedPenalty, 5);
  });

  it("rewards pinned memories", () => {
    const normal = scoreMemory(base, 1, opts).score;
    const pinned = scoreMemory({ ...base, pinned: 1 }, 1, opts).score;
    expect(pinned).toBeGreaterThan(normal);
  });

  it("decays score with age", () => {
    const fresh = scoreMemory(base, 1, opts).score;
    const old = scoreMemory({ ...base, updated_at: "2026-01-01T00:00:00Z" }, 1, opts).score;
    expect(old).toBeLessThan(fresh);
  });
});

describe("search ordering", () => {
  it("ranks a pinned memory above an identical unpinned one", () => {
    const db = freshDb();
    const a = remember(db, { text: "retry backoff policy" }).memory;
    const b = remember(db, { text: "retry backoff policy" }).memory;
    setFields(db, b.id, { pinned: 1 });
    const results = search(db, { query: "retry backoff policy" });
    expect(results[0]!.id).toBe(b.id);
    expect(a.id).not.toBe(b.id);
  });

  it("ranks an active memory above a stale duplicate", () => {
    const db = freshDb();
    const fresh = remember(db, { text: "deployment uses blue green" }).memory;
    const stale = remember(db, { text: "deployment uses blue green" }).memory;
    setFields(db, stale.id, { status: "stale" });
    const results = search(db, { query: "deployment blue green" });
    expect(results[0]!.id).toBe(fresh.id);
  });

  it("hides superseded memories by default", () => {
    const db = freshDb();
    const old = remember(db, { text: "old api endpoint" }).memory;
    setFields(db, old.id, { status: "superseded" });
    const results = search(db, { query: "old api endpoint" });
    expect(results.find((r) => r.id === old.id)).toBeUndefined();
    const withSuperseded = search(db, { query: "old api endpoint", includeSuperseded: true });
    expect(withSuperseded.find((r) => r.id === old.id)).toBeDefined();
  });
});
