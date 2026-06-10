// Retrieval + ranking. FTS5 finds candidates; a weighted score orders them.

import type { DB } from "./db.js";
import { type RankingWeights, DEFAULT_CONFIG } from "./config.js";
import { loadEvidence } from "./memory.js";
import type { MemoryRecord, RankedMemory, SourceRecord } from "./types.js";

const CANDIDATE_LIMIT = 200;

/**
 * Turn free text into a safe FTS5 MATCH expression: extract word tokens, quote
 * each (so punctuation can't break the query), and OR them for recall.
 * Returns null when there are no usable tokens.
 */
export function ftsMatchQuery(query: string): string | null {
  const tokens = query
    .toLowerCase()
    .match(/[a-z0-9_]+/gi)
    ?.filter((t) => t.length > 1);
  if (!tokens || tokens.length === 0) return null;
  return [...new Set(tokens)].map((t) => `"${t}"`).join(" OR ");
}

export interface SearchOptions {
  query?: string;
  project?: string | null;
  limit?: number;
  includeArchived?: boolean;
  includeSuperseded?: boolean;
  includeProposed?: boolean;
  weights?: RankingWeights;
  halfLifeDays?: number;
  now?: number; // injectable clock for tests
}

interface Candidate {
  memory: MemoryRecord;
  bm25: number | null; // null when retrieved by recency, not FTS
}

function gatherCandidates(db: DB, opts: SearchOptions): Candidate[] {
  const match = opts.query ? ftsMatchQuery(opts.query) : null;

  if (match) {
    const rows = db
      .prepare(
        `SELECT m.*, bm25(memories_fts) AS bm25
         FROM memories_fts
         JOIN memories m ON m.id = memories_fts.rowid
         WHERE memories_fts MATCH ?
         ORDER BY bm25 ASC
         LIMIT ?`,
      )
      .all(match, CANDIDATE_LIMIT) as Array<MemoryRecord & { bm25: number }>;
    return rows.map((r) => {
      const { bm25, ...memory } = r;
      return { memory: memory as MemoryRecord, bm25 };
    });
  }

  // No query (or no usable tokens): fall back to most-recently-updated.
  const rows = db
    .prepare(`SELECT * FROM memories ORDER BY updated_at DESC, id DESC LIMIT ?`)
    .all(CANDIDATE_LIMIT) as MemoryRecord[];
  return rows.map((memory) => ({ memory, bm25: null }));
}

function recencyDecay(updatedAt: string, now: number, halfLifeDays: number): number {
  const ageMs = now - Date.parse(updatedAt);
  if (!Number.isFinite(ageMs) || ageMs <= 0) return 1;
  const ageDays = ageMs / 86_400_000;
  return Math.pow(0.5, ageDays / halfLifeDays);
}

function scopeMatch(memoryProject: string | null, queryProject?: string | null): number {
  if (!queryProject) return 1; // no scope requested → neutral
  if (memoryProject === queryProject) return 1;
  if (memoryProject === null) return 0.5; // global memory, partially relevant
  return 0; // belongs to a different project
}

/** Min-max normalize bm25 so the best match → 1, worst → 0. */
function normalizeRelevance(candidates: Candidate[]): Map<number, number> {
  const scored = candidates.filter((c) => c.bm25 !== null);
  const rel = new Map<number, number>();
  if (scored.length === 0) {
    // recency fallback: neutral relevance
    for (const c of candidates) rel.set(c.memory.id, 0.5);
    return rel;
  }
  const values = scored.map((c) => c.bm25 as number);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min;
  for (const c of candidates) {
    if (c.bm25 === null) {
      rel.set(c.memory.id, 0.5);
    } else if (span === 0) {
      rel.set(c.memory.id, 1);
    } else {
      // bm25: smaller (more negative) is better → invert.
      rel.set(c.memory.id, (max - c.bm25) / span);
    }
  }
  return rel;
}

export interface ScoreBreakdown {
  relevance: number;
  recency: number;
  confidence: number;
  scope: number;
  pinned: number;
  penalty: number;
}

export function scoreMemory(
  memory: MemoryRecord,
  relevance: number,
  opts: { weights: RankingWeights; halfLifeDays: number; now: number; project?: string | null },
): { score: number; breakdown: ScoreBreakdown } {
  const w = opts.weights;
  const recency = recencyDecay(memory.updated_at, opts.now, opts.halfLifeDays);
  const scope = scopeMatch(memory.project, opts.project);
  const pinned = memory.pinned ? 1 : 0;

  let penalty = 0;
  if (memory.status === "stale" || memory.freshness === "stale") penalty += w.stalePenalty;
  if (memory.status === "disputed") penalty += w.disputedPenalty;

  const score =
    w.relevance * relevance +
    w.recency * recency +
    w.confidence * memory.confidence +
    w.scope * scope +
    w.pinned * pinned -
    penalty;

  return {
    score,
    breakdown: { relevance, recency, confidence: memory.confidence, scope, pinned, penalty },
  };
}

/** Search memories and return them ranked, with evidence attached. */
export function search(db: DB, opts: SearchOptions = {}): RankedMemory[] {
  const weights = opts.weights ?? DEFAULT_CONFIG.ranking;
  const halfLifeDays = opts.halfLifeDays ?? DEFAULT_CONFIG.recencyHalfLifeDays;
  const now = opts.now ?? Date.now();
  const limit = opts.limit ?? 10;

  let candidates = gatherCandidates(db, opts);

  // Status filtering.
  candidates = candidates.filter((c) => {
    if (c.memory.status === "archived" && !opts.includeArchived) return false;
    if (c.memory.status === "superseded" && !opts.includeSuperseded) return false;
    // Proposed candidates are unreviewed — never leak them into packs by default.
    if (c.memory.status === "proposed" && !opts.includeProposed) return false;
    return true;
  });

  // Hard scope filter: never leak another project's memory into a scoped query.
  if (opts.project) {
    candidates = candidates.filter(
      (c) => c.memory.project === opts.project || c.memory.project === null,
    );
  }

  const relevance = normalizeRelevance(candidates);

  const ranked = candidates
    .map((c) => {
      const { score } = scoreMemory(c.memory, relevance.get(c.memory.id) ?? 0.5, {
        weights,
        halfLifeDays,
        now,
        project: opts.project,
      });
      return { memory: c.memory, score };
    })
    // Deterministic tiebreak: newer memory first when scores are equal.
    .sort((a, b) => b.score - a.score || b.memory.id - a.memory.id)
    .slice(0, limit);

  return ranked.map(({ memory, score }) => ({
    ...memory,
    score,
    evidence: loadEvidence(db, memory.id),
  }));
}

export interface RawHit {
  source: SourceRecord;
  snippet: string;
}

/**
 * Search the raw archive (ingested sources) directly. Used to surface imported
 * chats/docs as evidence even before they've been distilled into memories.
 */
export function searchRaw(
  db: DB,
  opts: { query: string; project?: string | null; limit?: number },
): RawHit[] {
  const match = ftsMatchQuery(opts.query);
  if (!match) return [];
  const limit = opts.limit ?? 5;

  const rows = db
    .prepare(
      `SELECT s.*, snippet(sources_fts, 0, '«', '»', '…', 14) AS snip
       FROM sources_fts
       JOIN sources s ON s.id = sources_fts.rowid
       WHERE sources_fts MATCH ?
       ORDER BY bm25(sources_fts) ASC
       LIMIT ?`,
    )
    .all(match, CANDIDATE_LIMIT) as Array<SourceRecord & { snip: string }>;

  const filtered = opts.project
    ? rows.filter((r) => r.project === opts.project || r.project === null)
    : rows;

  return filtered.slice(0, limit).map((r) => {
    const { snip, ...source } = r;
    return { source: source as SourceRecord, snippet: snip };
  });
}
