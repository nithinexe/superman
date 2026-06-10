// Distillation pipeline: run undistilled raw sources through an Extractor and
// store the results as *proposed* memories (status='proposed') linked to their
// source as evidence. Proposed memories never enter context packs until a human
// approves them. Idempotent: each source is distilled at most once.

import type { DB } from "./db.js";
import type { Extractor } from "./extract.js";
import { normalizeText } from "./extract.js";
import type { MemoryType, SourceRecord } from "./types.js";

export interface DistillOptions {
  project?: string | null;
  /** Max sources to process this run. */
  limit?: number;
  /** Distill only this source (re-distills even if already done). */
  sourceId?: number;
  dryRun?: boolean;
}

export interface DistillStats {
  extractor: string;
  sourcesProcessed: number;
  candidatesCreated: number;
  skippedDuplicate: number;
  byType: Partial<Record<MemoryType, number>>;
}

/** Normalized texts of existing memories, so we don't re-propose known facts. */
function existingTexts(db: DB): Set<string> {
  const rows = db
    .prepare("SELECT text FROM memories WHERE status IN ('active','proposed','disputed','stale')")
    .all() as Array<{ text: string }>;
  return new Set(rows.map((r) => normalizeText(r.text)));
}

function selectSources(db: DB, opts: DistillOptions): SourceRecord[] {
  if (opts.sourceId !== undefined) {
    const row = db.prepare("SELECT * FROM sources WHERE id = ?").get(opts.sourceId);
    return row ? [row as SourceRecord] : [];
  }
  const params: unknown[] = [];
  let sql = "SELECT * FROM sources WHERE distilled = 0";
  if (opts.project) {
    sql += " AND (project = ? OR project IS NULL)";
    params.push(opts.project);
  }
  sql += " ORDER BY id ASC";
  if (opts.limit) {
    sql += " LIMIT ?";
    params.push(opts.limit);
  }
  return db.prepare(sql).all(...params) as SourceRecord[];
}

export async function distill(
  db: DB,
  extractor: Extractor,
  opts: DistillOptions = {},
): Promise<DistillStats> {
  const stats: DistillStats = {
    extractor: extractor.name,
    sourcesProcessed: 0,
    candidatesCreated: 0,
    skippedDuplicate: 0,
    byType: {},
  };

  const sources = selectSources(db, opts);
  const seen = existingTexts(db);

  // Phase 1 — gather (may be async, e.g. an LLM extractor). No DB writes here,
  // so a later sync transaction is safe (better-sqlite3 can't await mid-tx).
  interface Pending {
    source: SourceRecord;
    candidates: Array<{ type: MemoryType; text: string; confidence: number; rationale: string }>;
  }
  const pending: Pending[] = [];

  for (const source of sources) {
    stats.sourcesProcessed++;
    const extracted = await extractor.extract(source);
    const kept: Pending["candidates"] = [];
    for (const cand of extracted) {
      const norm = normalizeText(cand.text);
      if (seen.has(norm)) {
        stats.skippedDuplicate++;
        continue;
      }
      seen.add(norm);
      kept.push(cand);
      stats.candidatesCreated++;
      stats.byType[cand.type] = (stats.byType[cand.type] ?? 0) + 1;
    }
    pending.push({ source, candidates: kept });
  }

  // Phase 2 — write atomically.
  if (!opts.dryRun) {
    const insertMemory = db.prepare(
      `INSERT INTO memories (type, text, project, confidence, status, extractor, rationale)
       VALUES (@type, @text, @project, @confidence, 'proposed', @extractor, @rationale)`,
    );
    const linkEvidence = db.prepare(
      `INSERT OR IGNORE INTO memory_sources (memory_id, source_id) VALUES (?, ?)`,
    );
    const markDistilled = db.prepare("UPDATE sources SET distilled = 1 WHERE id = ?");

    const tx = db.transaction(() => {
      for (const { source, candidates } of pending) {
        for (const cand of candidates) {
          const info = insertMemory.run({
            type: cand.type,
            text: cand.text,
            project: source.project ?? opts.project ?? null,
            confidence: cand.confidence,
            extractor: extractor.name,
            rationale: cand.rationale,
          });
          linkEvidence.run(Number(info.lastInsertRowid), source.id);
        }
        markDistilled.run(source.id);
      }
    });
    tx();
  }

  return stats;
}
