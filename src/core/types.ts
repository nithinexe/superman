// Shared domain types for Superman's memory core.

export type MemoryType =
  | "fact"
  | "decision"
  | "preference"
  | "task"
  | "risk"
  | "open_question"
  | "note";

export const MEMORY_TYPES: MemoryType[] = [
  "fact",
  "decision",
  "preference",
  "task",
  "risk",
  "open_question",
  "note",
];

export type MemoryStatus =
  | "proposed" // extracted candidate, awaiting human review
  | "active"
  | "stale"
  | "superseded"
  | "disputed"
  | "archived";

export const MEMORY_STATUSES: MemoryStatus[] = [
  "proposed",
  "active",
  "stale",
  "superseded",
  "disputed",
  "archived",
];

export type Freshness = "current" | "aging" | "stale";

export type SourceType =
  | "manual"
  | "markdown"
  | "json"
  | "git"
  | "chat"
  | "ticket"
  | "pr";

export interface SourceRecord {
  id: number;
  source_type: SourceType;
  uri: string | null;
  title: string | null;
  content: string | null;
  excerpt: string | null;
  hash: string | null;
  timestamp: string | null;
  project: string | null;
  created_at: string;
}

export interface MemoryRecord {
  id: number;
  type: MemoryType;
  text: string;
  project: string | null;
  confidence: number;
  freshness: Freshness;
  status: MemoryStatus;
  pinned: number; // 0 | 1 (SQLite boolean)
  superseded_by: number | null;
  extractor: string | null; // how it was extracted; null = manual
  rationale: string | null; // why it was proposed (shown during review)
  created_at: string;
  updated_at: string;
}

export interface Evidence {
  source: SourceRecord;
  excerpt: string | null;
}

/** A memory joined with its evidence + score, as returned by search/compile. */
export interface RankedMemory extends MemoryRecord {
  score: number;
  evidence: Evidence[];
}
