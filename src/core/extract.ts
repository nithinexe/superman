// Extraction: turn a raw source record into candidate memories.
//
// Like SourceAdapter for ingestion, `Extractor` is the seam here: the heuristic
// extractor below uses marker patterns (no LLM, fully inspectable), and an
// LLM-backed extractor can later implement the same interface without touching
// the distill pipeline or review flow.

import type { MemoryType, SourceRecord } from "./types.js";

export interface MemoryCandidate {
  type: MemoryType;
  text: string;
  confidence: number;
  /** Short reason this was proposed, surfaced during review. */
  rationale: string;
}

export interface Extractor {
  name: string;
  extract(record: SourceRecord): MemoryCandidate[] | Promise<MemoryCandidate[]>;
}

interface Marker {
  type: MemoryType;
  /** Higher = checked first; first matching type wins for a unit. */
  priority: number;
  pattern: RegExp;
  confidence: number;
  rationale: string;
}

// Ordered by priority (decisions are the most valuable, generic facts the least).
const MARKERS: Marker[] = [
  { type: "decision", priority: 60, pattern: /\b(decided|decision:|we(?:'ll| will)\s|let'?s go with|going with|chose to|agreed to|we should use|opt(?:ed)? for)\b/i, confidence: 0.65, rationale: "decision language" },
  { type: "risk", priority: 50, pattern: /\b(risk|careful|warning|caution|must not|do not|don'?t\s|avoid|gotcha|breaks?\b|fragile|dangerous)\b/i, confidence: 0.55, rationale: "risk/caution language" },
  { type: "preference", priority: 40, pattern: /\b(prefer\w*|always|never|from now on|please always|i like|we like|by convention|style:|convention:)\b/i, confidence: 0.55, rationale: "preference/convention language" },
  { type: "task", priority: 30, pattern: /\b(TODO|FIXME|we need to|next step|should implement|let'?s build|need to add|action item|follow[- ]up)\b/i, confidence: 0.5, rationale: "task/action language" },
  { type: "open_question", priority: 20, pattern: /\b(open question|not sure|unsure|TBD|to be decided|unclear|do we|should we)\b|\?\s*$/i, confidence: 0.45, rationale: "open-question language" },
];

const MIN_UNIT = 12;
const MAX_UNIT = 400;

/** Strip a leading "role:" prefix that chat adapters add. */
function stripRole(line: string): string {
  return line.replace(/^\s*(user|assistant|human|system|[A-Z][a-z]+)\s*:\s*/, "");
}

/** Split content into reviewable units: lines, and sentences within long lines. */
function units(content: string): string[] {
  const out: string[] = [];
  for (const rawLine of content.split(/\r?\n/)) {
    const line = stripRole(rawLine).trim();
    if (!line) continue;
    if (line.length <= MAX_UNIT) {
      out.push(line);
    } else {
      // Break long paragraphs into sentences.
      for (const s of line.split(/(?<=[.!?])\s+/)) {
        const t = s.trim();
        if (t) out.push(t);
      }
    }
  }
  return out;
}

export function normalizeText(text: string): string {
  return text.toLowerCase().replace(/\s+/g, " ").replace(/[.,;:!?]+$/, "").trim();
}

export interface HeuristicOptions {
  /** Minimum confidence to emit. */
  minConfidence?: number;
}

export function heuristicExtractor(opts: HeuristicOptions = {}): Extractor {
  const minConfidence = opts.minConfidence ?? 0;
  return {
    name: "heuristic-v1",
    extract(record: SourceRecord): MemoryCandidate[] {
      const content = record.content ?? "";
      const seen = new Set<string>();
      const candidates: MemoryCandidate[] = [];

      for (const unit of units(content)) {
        if (unit.length < MIN_UNIT || unit.length > MAX_UNIT) continue;
        const matched = [...MARKERS]
          .sort((a, b) => b.priority - a.priority)
          .find((m) => m.pattern.test(unit));
        if (!matched) continue;
        if (matched.confidence < minConfidence) continue;

        const norm = normalizeText(unit);
        if (seen.has(norm)) continue;
        seen.add(norm);

        candidates.push({
          type: matched.type,
          text: unit,
          confidence: matched.confidence,
          rationale: `${matched.rationale} (heuristic)`,
        });
      }
      return candidates;
    },
  };
}
