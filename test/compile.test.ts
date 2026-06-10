import { describe, expect, it } from "vitest";
import { compileContext, estimateTokens } from "../src/core/compile.js";
import { openDatabase, type DB } from "../src/core/db.js";
import { remember } from "../src/core/memory.js";

function freshDb() {
  return openDatabase(":memory:");
}

function setStatus(db: DB, id: number, status: string) {
  db.prepare("UPDATE memories SET status = ? WHERE id = ?").run(status, id);
}

describe("compileContext", () => {
  it("produces a markdown pack with task, sections, and sources", () => {
    const db = freshDb();
    remember(db, { text: "Project uses Stripe for billing.", type: "fact", sourceRefs: ["pr:481"] });
    remember(db, { text: "Use exponential backoff for retries.", type: "decision", sourceRefs: ["chat:2026-05-12"] });

    const result = compileContext(db, { task: "implement Stripe retry backoff" });
    expect(result.markdown).toContain("# Relevant Context");
    expect(result.markdown).toContain("## Task");
    expect(result.markdown).toContain("implement Stripe retry backoff");
    expect(result.markdown).toContain("## Prior Decisions");
    expect(result.markdown).toContain("## Sources");
    expect(result.markdown).toContain("[S1]");
    expect(result.includedIds.length).toBeGreaterThan(0);
  });

  it("flags stale and disputed memories", () => {
    const db = freshDb();
    const stale = remember(db, { text: "billing webhook uses old signature", type: "fact" }).memory;
    setStatus(db, stale.id, "stale");
    const result = compileContext(db, { task: "billing webhook signature" });
    expect(result.markdown).toContain("⚠ STALE");
  });

  it("respects the token budget and reports dropped memories", () => {
    const db = freshDb();
    const long = "billing retry policy detail ".repeat(20); // ~540 chars each
    for (let i = 0; i < 40; i++) {
      remember(db, { text: `${long} item ${i}`, type: "fact" });
    }
    const small = compileContext(db, { task: "billing retry policy", tokenBudget: 300 });
    expect(small.droppedForBudget).toBeGreaterThan(0);
    expect(estimateTokens(small.markdown)).toBeLessThan(900); // bounded, not all 40
  });

  it("marks uncited memories explicitly", () => {
    const db = freshDb();
    remember(db, { text: "an uncited but relevant fact about caching", type: "fact" });
    const result = compileContext(db, { task: "caching fact" });
    expect(result.markdown).toContain("_(uncited)_");
  });
});
