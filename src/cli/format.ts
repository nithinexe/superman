// Human-readable formatting for CLI output. JSON output is handled inline by
// each command via JSON.stringify, so this is only the pretty path.

import type { Evidence, MemoryRecord, RankedMemory } from "../core/types.js";

function sourceLine(ev: Evidence): string {
  const s = ev.source;
  const ref = s.uri ?? s.title ?? `${s.source_type}`;
  return `src_${s.id} ${s.source_type} (${ref})`;
}

export function formatSearchResults(results: RankedMemory[]): string {
  if (results.length === 0) return "No matching memories.";
  const out: string[] = [];
  for (const m of results) {
    out.push(
      `mem_${m.id}  [${m.type}]  score ${m.score.toFixed(2)}  ` +
        `(confidence ${m.confidence.toFixed(2)}, ${m.freshness}, ${m.status})`,
    );
    out.push(`  ${m.text}`);
    if (m.evidence.length > 0) {
      const refs = m.evidence
        .map((e) => e.source.uri ?? e.source.title ?? `src_${e.source.id}`)
        .join(", ");
      out.push(`  sources: ${refs}`);
    } else {
      out.push(`  sources: (uncited)`);
    }
    out.push("");
  }
  return out.join("\n").trimEnd();
}

export function formatMemory(memory: MemoryRecord, evidence: Evidence[]): string {
  const out: string[] = [];
  out.push(`Memory mem_${memory.id}`);
  out.push(`  type:       ${memory.type}`);
  out.push(`  project:    ${memory.project ?? "(none)"}`);
  out.push(`  status:     ${memory.status}`);
  out.push(`  freshness:  ${memory.freshness}`);
  out.push(`  confidence: ${memory.confidence.toFixed(2)}`);
  out.push(`  pinned:     ${memory.pinned ? "yes" : "no"}`);
  if (memory.superseded_by) out.push(`  superseded_by: mem_${memory.superseded_by}`);
  out.push(`  created:    ${memory.created_at}`);
  out.push(`  updated:    ${memory.updated_at}`);
  out.push("");
  out.push(`  ${memory.text}`);
  out.push("");
  if (evidence.length === 0) {
    out.push("Evidence: (none — uncited memory)");
  } else {
    out.push("Evidence:");
    for (const ev of evidence) {
      out.push(`  ${sourceLine(ev)}`);
      const ex = ev.excerpt ?? ev.source.excerpt;
      if (ex) out.push(`     "${ex}"`);
    }
  }
  return out.join("\n");
}
