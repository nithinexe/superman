import { describe, expect, it } from "vitest";
import { openDatabase } from "../src/core/db.js";
import { ingest, type RawRecord, type SourceAdapter } from "../src/core/ingest.js";
import { searchRaw } from "../src/core/search.js";

function arrayAdapter(records: RawRecord[]): SourceAdapter {
  return { name: "test", records: () => records };
}

function freshDb() {
  return openDatabase(":memory:");
}

describe("ingest pipeline", () => {
  it("stores records and reports stats", async () => {
    const db = freshDb();
    const stats = await ingest(
      db,
      arrayAdapter([
        { source_type: "chat", uri: "a", content: "Stripe billing retry policy" },
        { source_type: "chat", uri: "b", content: "OAuth login flow notes" },
      ]),
    );
    expect(stats.seen).toBe(2);
    expect(stats.added).toBe(2);
    const count = db.prepare("SELECT COUNT(*) c FROM sources").get() as { c: number };
    expect(count.c).toBe(2);
  });

  it("dedups identical content across runs (idempotent re-import)", async () => {
    const db = freshDb();
    const recs: RawRecord[] = [{ source_type: "chat", uri: "a", content: "same content here" }];
    await ingest(db, arrayAdapter(recs));
    const second = await ingest(db, arrayAdapter(recs));
    expect(second.added).toBe(0);
    expect(second.skippedDuplicate).toBe(1);
    const count = db.prepare("SELECT COUNT(*) c FROM sources").get() as { c: number };
    expect(count.c).toBe(1);
  });

  it("redacts secrets in ingested content", async () => {
    const db = freshDb();
    const stats = await ingest(
      db,
      arrayAdapter([{ source_type: "chat", uri: "a", content: "key AKIAIOSFODNN7EXAMPLE leaked" }]),
    );
    expect(stats.redactedSecrets).toBeGreaterThan(0);
    const row = db.prepare("SELECT content FROM sources WHERE id = 1").get() as { content: string };
    expect(row.content).not.toContain("AKIAIOSFODNN7EXAMPLE");
  });

  it("dry-run writes nothing", async () => {
    const db = freshDb();
    const stats = await ingest(
      db,
      arrayAdapter([{ source_type: "chat", uri: "a", content: "ephemeral content" }]),
      { dryRun: true },
    );
    expect(stats.added).toBe(1);
    const count = db.prepare("SELECT COUNT(*) c FROM sources").get() as { c: number };
    expect(count.c).toBe(0);
  });

  it("skips too-short content", async () => {
    const db = freshDb();
    const stats = await ingest(
      db,
      arrayAdapter([
        { source_type: "chat", uri: "a", content: "ok" },
        { source_type: "chat", uri: "b", content: "this one is long enough to keep" },
      ]),
      { minContentLength: 5 },
    );
    expect(stats.skippedShort).toBe(1);
    expect(stats.added).toBe(1);
  });

  it("ingested content is retrievable via searchRaw", async () => {
    const db = freshDb();
    await ingest(
      db,
      arrayAdapter([{ source_type: "chat", uri: "a", title: "t", content: "exponential backoff for Stripe retries" }]),
    );
    const hits = searchRaw(db, { query: "stripe backoff" });
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0]!.snippet.toLowerCase()).toContain("backoff");
  });
});
