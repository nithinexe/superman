// Core memory operations: create (remember), read (get), and evidence loading.

import type { DB } from "./db.js";
import { redact } from "./redact.js";
import {
  type Evidence,
  type MemoryRecord,
  type MemoryType,
  type SourceRecord,
  type SourceType,
} from "./types.js";

export interface RememberInput {
  text: string;
  type?: MemoryType;
  project?: string | null;
  confidence?: number;
  pinned?: boolean;
  /** Existing source ids to attach as evidence. */
  sourceIds?: number[];
  /**
   * Free-form source labels (e.g. "chat:2026-05-12", "pr:481"). Each becomes a
   * lightweight `sources` row so even quick notes keep a citation trail.
   */
  sourceRefs?: string[];
}

export interface RememberResult {
  memory: MemoryRecord;
  redactions: string[];
}

/** Confidence defaults by how the memory originated. */
function defaultConfidence(input: RememberInput): number {
  if (input.confidence !== undefined) return input.confidence;
  // Manual, citation-free notes are inherently lower trust.
  const hasEvidence =
    (input.sourceIds?.length ?? 0) + (input.sourceRefs?.length ?? 0) > 0;
  return hasEvidence ? 0.7 : 0.6;
}

export function createSource(
  db: DB,
  src: {
    source_type: SourceType;
    uri?: string | null;
    title?: string | null;
    content?: string | null;
    excerpt?: string | null;
    project?: string | null;
    timestamp?: string | null;
    hash?: string | null;
  },
): number {
  const info = db
    .prepare(
      `INSERT INTO sources (source_type, uri, title, content, excerpt, project, timestamp, hash)
       VALUES (@source_type, @uri, @title, @content, @excerpt, @project, @timestamp, @hash)`,
    )
    .run({
      source_type: src.source_type,
      uri: src.uri ?? null,
      title: src.title ?? null,
      content: src.content ?? null,
      excerpt: src.excerpt ?? null,
      project: src.project ?? null,
      timestamp: src.timestamp ?? null,
      hash: src.hash ?? null,
    });
  return Number(info.lastInsertRowid);
}

/**
 * Parse a free-form source ref like "chat:2026-05-12" or "pr:481" into a
 * (type, uri) pair. Unknown prefixes fall back to a manual source.
 */
function refToSource(ref: string): {
  source_type: SourceType;
  uri: string;
  title: string;
} {
  const idx = ref.indexOf(":");
  const known: Record<string, SourceType> = {
    chat: "chat",
    pr: "pr",
    ticket: "ticket",
    git: "git",
    commit: "git",
    md: "markdown",
    markdown: "markdown",
    json: "json",
    manual: "manual",
  };
  if (idx > 0) {
    const prefix = ref.slice(0, idx).toLowerCase();
    const type = known[prefix];
    if (type) return { source_type: type, uri: ref, title: ref };
  }
  return { source_type: "manual", uri: ref, title: ref };
}

/**
 * Store a user-approved memory. Redacts secrets, records evidence sources, and
 * indexes the text for search (via triggers). Runs in a single transaction.
 */
export function remember(db: DB, input: RememberInput): RememberResult {
  const { text, redactions } = redact(input.text);
  const type: MemoryType = input.type ?? "note";
  const project = input.project ?? null;
  const confidence = defaultConfidence(input);

  const tx = db.transaction((): MemoryRecord => {
    const info = db
      .prepare(
        `INSERT INTO memories (type, text, project, confidence, pinned)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .run(type, text, project, confidence, input.pinned ? 1 : 0);
    const memoryId = Number(info.lastInsertRowid);

    const link = db.prepare(
      `INSERT OR IGNORE INTO memory_sources (memory_id, source_id) VALUES (?, ?)`,
    );

    for (const sid of input.sourceIds ?? []) link.run(memoryId, sid);

    for (const ref of input.sourceRefs ?? []) {
      const s = refToSource(ref);
      const sid = createSource(db, {
        source_type: s.source_type,
        uri: s.uri,
        title: s.title,
        project,
      });
      link.run(memoryId, sid);
    }

    return getMemoryRecord(db, memoryId)!;
  });

  return { memory: tx(), redactions };
}

export function getMemoryRecord(db: DB, id: number): MemoryRecord | null {
  const row = db.prepare("SELECT * FROM memories WHERE id = ?").get(id);
  return (row as MemoryRecord | undefined) ?? null;
}

export function loadEvidence(db: DB, memoryId: number): Evidence[] {
  const rows = db
    .prepare(
      `SELECT s.*, ms.excerpt AS link_excerpt
       FROM memory_sources ms
       JOIN sources s ON s.id = ms.source_id
       WHERE ms.memory_id = ?
       ORDER BY s.id`,
    )
    .all(memoryId) as Array<SourceRecord & { link_excerpt: string | null }>;

  return rows.map((r) => {
    const { link_excerpt, ...source } = r;
    return { source: source as SourceRecord, excerpt: link_excerpt };
  });
}

export interface MemoryWithEvidence {
  memory: MemoryRecord;
  evidence: Evidence[];
}

export function getMemory(db: DB, id: number): MemoryWithEvidence | null {
  const memory = getMemoryRecord(db, id);
  if (!memory) return null;
  return { memory, evidence: loadEvidence(db, id) };
}
