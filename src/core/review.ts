// Review workflow: the human gate between proposed candidates and active
// memory. Nothing extracted becomes usable context until it's approved here.

import type { DB } from "./db.js";
import { getMemory, type MemoryWithEvidence } from "./memory.js";

export interface ReviewListOptions {
  project?: string | null;
  limit?: number;
}

/** List proposed candidates awaiting review, highest-confidence first. */
export function listCandidates(db: DB, opts: ReviewListOptions = {}): MemoryWithEvidence[] {
  const params: unknown[] = [];
  let sql = "SELECT id FROM memories WHERE status = 'proposed'";
  if (opts.project) {
    sql += " AND (project = ? OR project IS NULL)";
    params.push(opts.project);
  }
  sql += " ORDER BY confidence DESC, id ASC";
  if (opts.limit) {
    sql += " LIMIT ?";
    params.push(opts.limit);
  }
  const ids = (db.prepare(sql).all(...params) as Array<{ id: number }>).map((r) => r.id);
  return ids.map((id) => getMemory(db, id)!).filter(Boolean);
}

export function countCandidates(db: DB, project?: string | null): number {
  const row = project
    ? db
        .prepare(
          "SELECT COUNT(*) c FROM memories WHERE status = 'proposed' AND (project = ? OR project IS NULL)",
        )
        .get(project)
    : db.prepare("SELECT COUNT(*) c FROM memories WHERE status = 'proposed'").get();
  return (row as { c: number }).c;
}

const NOW = "strftime('%Y-%m-%dT%H:%M:%fZ','now')";

/**
 * Approve a candidate: it becomes an active memory. Human approval raises
 * confidence to at least 0.75. Returns the updated memory, or null if the id
 * isn't a proposed candidate.
 */
export function approveCandidate(db: DB, id: number): MemoryWithEvidence | null {
  const info = db
    .prepare(
      `UPDATE memories
       SET status = 'active',
           confidence = MAX(confidence, 0.75),
           updated_at = ${NOW}
       WHERE id = ? AND status = 'proposed'`,
    )
    .run(id);
  if (info.changes === 0) return null;
  return getMemory(db, id);
}

/** Reject a candidate: archived (hidden, but kept for audit). */
export function rejectCandidate(db: DB, id: number): boolean {
  const info = db
    .prepare(
      `UPDATE memories SET status = 'archived', updated_at = ${NOW}
       WHERE id = ? AND status = 'proposed'`,
    )
    .run(id);
  return info.changes > 0;
}

/** Edit a candidate's text before approving. Returns the updated memory. */
export function editCandidate(db: DB, id: number, text: string): MemoryWithEvidence | null {
  const info = db
    .prepare(
      `UPDATE memories SET text = ?, updated_at = ${NOW} WHERE id = ? AND status = 'proposed'`,
    )
    .run(text, id);
  if (info.changes === 0) return null;
  return getMemory(db, id);
}

export interface BulkResult {
  approved?: number;
  rejected?: number;
}

export function approveAll(db: DB, project?: string | null): number {
  const candidates = listCandidates(db, { project });
  let n = 0;
  for (const c of candidates) if (approveCandidate(db, c.memory.id)) n++;
  return n;
}

export function rejectAll(db: DB, project?: string | null): number {
  const candidates = listCandidates(db, { project });
  let n = 0;
  for (const c of candidates) if (rejectCandidate(db, c.memory.id)) n++;
  return n;
}
