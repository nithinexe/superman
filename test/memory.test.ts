import { describe, expect, it } from "vitest";
import { openDatabase } from "../src/core/db.js";
import { getMemory, remember } from "../src/core/memory.js";
import { search } from "../src/core/search.js";

function freshDb() {
  return openDatabase(":memory:");
}

describe("remember + getMemory", () => {
  it("stores a memory and reads it back", () => {
    const db = freshDb();
    const { memory } = remember(db, {
      text: "Use SQLite for the MVP memory store.",
      type: "decision",
      project: "superman",
    });
    const found = getMemory(db, memory.id);
    expect(found).not.toBeNull();
    expect(found!.memory.type).toBe("decision");
    expect(found!.memory.text).toContain("SQLite");
    expect(found!.memory.status).toBe("active");
  });

  it("creates evidence rows from source refs", () => {
    const db = freshDb();
    const { memory } = remember(db, {
      text: "Retries must not duplicate invoice credits.",
      type: "decision",
      project: "billing",
      sourceRefs: ["chat:2026-05-12", "pr:481"],
    });
    const found = getMemory(db, memory.id)!;
    expect(found.evidence).toHaveLength(2);
    const uris = found.evidence.map((e) => e.source.uri);
    expect(uris).toContain("chat:2026-05-12");
    expect(uris).toContain("pr:481");
    expect(found.evidence.find((e) => e.source.uri === "pr:481")!.source.source_type).toBe("pr");
  });

  it("redacts secrets before storing", () => {
    const db = freshDb();
    const { memory, redactions } = remember(db, {
      text: "deploy key AKIAIOSFODNN7EXAMPLE rotated",
    });
    expect(redactions.length).toBeGreaterThan(0);
    const found = getMemory(db, memory.id)!;
    expect(found.memory.text).not.toContain("AKIAIOSFODNN7EXAMPLE");
  });

  it("gives cited memories higher default confidence than uncited", () => {
    const db = freshDb();
    const cited = remember(db, { text: "fact one", sourceRefs: ["chat:x"] }).memory;
    const uncited = remember(db, { text: "fact two" }).memory;
    expect(cited.confidence).toBeGreaterThan(uncited.confidence);
  });
});

describe("search", () => {
  it("finds memories by keyword and attaches evidence", () => {
    const db = freshDb();
    remember(db, { text: "Stripe retry backoff uses exponential delay.", type: "fact", sourceRefs: ["pr:481"] });
    remember(db, { text: "The login page uses OAuth.", type: "fact" });

    const results = search(db, { query: "stripe retry" });
    expect(results.length).toBeGreaterThan(0);
    expect(results[0]!.text).toContain("Stripe");
    expect(results[0]!.evidence.length).toBeGreaterThan(0);
  });

  it("does not leak other projects into a scoped query", () => {
    const db = freshDb();
    remember(db, { text: "shared retry policy", type: "fact", project: "billing" });
    remember(db, { text: "retry policy for search index", type: "fact", project: "search" });

    const results = search(db, { query: "retry policy", project: "billing" });
    const projects = results.map((r) => r.project);
    expect(projects).not.toContain("search");
  });

  it("falls back to recency when query has no usable tokens", () => {
    const db = freshDb();
    remember(db, { text: "first memory" });
    const second = remember(db, { text: "second memory" }).memory;
    const results = search(db, { query: "!" });
    expect(results[0]!.id).toBe(second.id);
  });
});
