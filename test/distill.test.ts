import { describe, expect, it } from "vitest";
import { openDatabase, type DB } from "../src/core/db.js";
import { ingest, type RawRecord, type SourceAdapter } from "../src/core/ingest.js";
import { distill } from "../src/core/distill.js";
import { heuristicExtractor, normalizeText } from "../src/core/extract.js";
import { approveCandidate, listCandidates, rejectCandidate } from "../src/core/review.js";
import { compileContext } from "../src/core/compile.js";
import { search } from "../src/core/search.js";

function freshDb() {
  return openDatabase(":memory:");
}

function arrayAdapter(records: RawRecord[]): SourceAdapter {
  return { name: "test", records: () => records };
}

async function seed(db: DB, contents: string[], project = "billing") {
  await ingest(
    db,
    arrayAdapter(contents.map((c, i) => ({ source_type: "chat", uri: `s${i}`, content: c, project }))),
  );
}

describe("heuristicExtractor", () => {
  it("classifies decision / preference / risk / task / open-question markers", () => {
    const ex = heuristicExtractor();
    const mk = (content: string) =>
      ex.extract({ id: 1, source_type: "chat", uri: null, title: null, content, excerpt: null, hash: null, timestamp: null, project: null, created_at: "" } as any);

    expect(mk("We decided to use SQLite for the MVP store.")[0]?.type).toBe("decision");
    expect(mk("We must not duplicate invoice credits on retry.")[0]?.type).toBe("risk");
    expect(mk("Sunny prefers concise engineering prose.")[0]?.type).toBe("preference");
    expect(mk("TODO: implement the MCP server next.")[0]?.type).toBe("task");
    expect(mk("Should we backfill old retries?")[0]?.type).toBe("open_question");
  });

  it("ignores chatter without markers", () => {
    const ex = heuristicExtractor();
    const out = ex.extract({ content: "Thanks, that looks good to me." } as any);
    expect(out).toHaveLength(0);
  });
});

describe("distill", () => {
  it("creates proposed candidates linked to their source", async () => {
    const db = freshDb();
    await seed(db, ["We decided to use exponential backoff for Stripe retries."]);
    const stats = await distill(db, heuristicExtractor());
    expect(stats.candidatesCreated).toBeGreaterThan(0);

    const pending = listCandidates(db);
    expect(pending.length).toBe(stats.candidatesCreated);
    expect(pending[0]!.memory.status).toBe("proposed");
    expect(pending[0]!.evidence.length).toBeGreaterThan(0); // linked to source
  });

  it("is idempotent — re-distilling the same sources adds nothing", async () => {
    const db = freshDb();
    await seed(db, ["We decided to ship the CLI first."]);
    await distill(db, heuristicExtractor());
    const before = listCandidates(db).length;
    const second = await distill(db, heuristicExtractor());
    expect(second.sourcesProcessed).toBe(0); // already marked distilled
    expect(listCandidates(db).length).toBe(before);
  });

  it("dedups candidates against existing memory text", async () => {
    const db = freshDb();
    await seed(db, [
      "We decided to use SQLite for storage.",
      "We decided to use SQLite for storage.", // duplicate content → deduped at ingest
    ]);
    const stats = await distill(db, heuristicExtractor());
    const texts = listCandidates(db).map((c) => normalizeText(c.memory.text));
    expect(new Set(texts).size).toBe(texts.length); // no dup candidate texts
    expect(stats.candidatesCreated).toBeGreaterThan(0);
  });

  it("dry-run extracts but writes nothing", async () => {
    const db = freshDb();
    await seed(db, ["We decided to defer the web UI."]);
    const stats = await distill(db, heuristicExtractor(), { dryRun: true });
    expect(stats.candidatesCreated).toBeGreaterThan(0);
    expect(listCandidates(db)).toHaveLength(0);
  });
});

describe("review gate", () => {
  it("proposed candidates never appear in search or compiled packs", async () => {
    const db = freshDb();
    await seed(db, ["We decided to use exponential backoff for Stripe retries."]);
    await distill(db, heuristicExtractor());

    const results = search(db, { query: "stripe backoff" });
    expect(results.every((r) => r.status !== "proposed")).toBe(true);

    const pack = compileContext(db, { task: "stripe backoff", rawLimit: 0 });
    expect(pack.includedIds).toHaveLength(0); // nothing approved yet
  });

  it("approving makes a candidate active and packable", async () => {
    const db = freshDb();
    await seed(db, ["We decided to use exponential backoff for Stripe retries."]);
    await distill(db, heuristicExtractor());
    const cand = listCandidates(db)[0]!;

    const approved = approveCandidate(db, cand.memory.id)!;
    expect(approved.memory.status).toBe("active");
    expect(approved.memory.confidence).toBeGreaterThanOrEqual(0.75);

    const pack = compileContext(db, { task: "stripe backoff", rawLimit: 0 });
    expect(pack.includedIds).toContain(cand.memory.id);
    expect(listCandidates(db)).toHaveLength(0); // no longer pending
  });

  it("rejecting archives a candidate and removes it from review", async () => {
    const db = freshDb();
    await seed(db, ["TODO: wire up the MCP server."]);
    await distill(db, heuristicExtractor());
    const cand = listCandidates(db)[0]!;
    expect(rejectCandidate(db, cand.memory.id)).toBe(true);
    expect(listCandidates(db)).toHaveLength(0);
    // rejecting a non-candidate returns false
    expect(rejectCandidate(db, cand.memory.id)).toBe(false);
  });
});
