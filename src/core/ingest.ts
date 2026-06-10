// Ingestion core.
//
// Every way of getting data into Superman — manual notes, markdown/JSON files,
// Claude Code transcripts, vendor chat exports, a Playwright-driven web session
// — reduces to the same thing: a stream of `RawRecord`s flowing into the raw
// archive. A `SourceAdapter` produces that stream; this pipeline is what
// dedups, redacts, and stores it. New sources = new adapters, nothing else.

import { createHash } from "node:crypto";
import { createSource } from "./memory.js";
import { redact } from "./redact.js";
import type { DB } from "./db.js";
import type { SourceType } from "./types.js";

/** A normalized unit of raw source content, before it enters the archive. */
export interface RawRecord {
  source_type: SourceType;
  /** Stable identifier used for dedup, e.g. "claude-code:<session>:<uuid>". */
  uri?: string;
  title?: string;
  content: string;
  timestamp?: string;
  project?: string | null;
  /** Adapter-specific extras (role, branch, etc.). Stored for provenance. */
  meta?: Record<string, unknown>;
}

/** A pluggable source. `ingest()` knows nothing about where records come from. */
export interface SourceAdapter {
  name: string;
  describe?(): string;
  records(): AsyncIterable<RawRecord> | Iterable<RawRecord>;
}

export interface IngestOptions {
  /** Override/append a project scope onto every record that lacks one. */
  project?: string | null;
  /** Compute everything but write nothing. */
  dryRun?: boolean;
  /** Skip records whose content is shorter than this (noise filter). */
  minContentLength?: number;
}

export interface IngestStats {
  adapter: string;
  seen: number;
  added: number;
  skippedDuplicate: number;
  skippedShort: number;
  redactedSecrets: number;
  sampleTitles: string[];
}

/** Content hash for dedup — same source_type + uri + content ⇒ same record. */
export function recordHash(r: RawRecord): string {
  return createHash("sha256")
    .update(`${r.source_type}\n${r.uri ?? ""}\n${r.content}`)
    .digest("hex");
}

export async function ingest(
  db: DB,
  adapter: SourceAdapter,
  opts: IngestOptions = {},
): Promise<IngestStats> {
  const minLen = opts.minContentLength ?? 1;
  const stats: IngestStats = {
    adapter: adapter.name,
    seen: 0,
    added: 0,
    skippedDuplicate: 0,
    skippedShort: 0,
    redactedSecrets: 0,
    sampleTitles: [],
  };

  const existsStmt = db.prepare("SELECT 1 FROM sources WHERE hash = ? LIMIT 1");
  const insertOne = (r: RawRecord, hash: string, content: string) =>
    createSource(db, {
      source_type: r.source_type,
      uri: r.uri ?? null,
      title: r.title ?? null,
      content,
      excerpt: content.slice(0, 280),
      project: r.project ?? opts.project ?? null,
      timestamp: r.timestamp ?? null,
      hash,
    });

  // Buffer records so the whole import is one transaction (fast + atomic).
  const pending: Array<{ record: RawRecord; hash: string; content: string }> = [];
  const seenHashes = new Set<string>();

  for await (const record of toAsync(adapter.records())) {
    stats.seen++;
    if (!record.content || record.content.trim().length < minLen) {
      stats.skippedShort++;
      continue;
    }

    const { text, redactions } = redact(record.content);
    const hash = recordHash({ ...record, content: text });

    // Dedup against both the DB and this batch.
    if (seenHashes.has(hash) || existsStmt.get(hash)) {
      stats.skippedDuplicate++;
      continue;
    }
    seenHashes.add(hash);
    stats.redactedSecrets += redactions.length;
    if (stats.sampleTitles.length < 5 && record.title) {
      stats.sampleTitles.push(record.title);
    }
    pending.push({ record, hash, content: text });
  }

  stats.added = pending.length;

  if (!opts.dryRun && pending.length > 0) {
    const tx = db.transaction(() => {
      for (const p of pending) insertOne(p.record, p.hash, p.content);
    });
    tx();
  }

  return stats;
}

async function* toAsync<T>(it: AsyncIterable<T> | Iterable<T>): AsyncIterable<T> {
  if (Symbol.asyncIterator in Object(it)) {
    yield* it as AsyncIterable<T>;
  } else {
    for (const x of it as Iterable<T>) yield x;
  }
}
