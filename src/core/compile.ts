// Context compiler: turn a task into a compact, cited markdown context pack.

import type { DB } from "./db.js";
import { type RankingWeights, DEFAULT_CONFIG } from "./config.js";
import { search, searchRaw } from "./search.js";
import type { Evidence, MemoryType, RankedMemory } from "./types.js";

export interface CompileOptions {
  task: string;
  project?: string | null;
  tokenBudget?: number; // approx; ~4 chars/token
  now?: number;
  weights?: RankingWeights;
  halfLifeDays?: number;
  /** Max raw-archive excerpts to append (0 disables). Default 3. */
  rawLimit?: number;
}

export interface CompileResult {
  markdown: string;
  sources: string[]; // citation labels, e.g. ["mem_12", "chat:..."]
  includedIds: number[];
  droppedForBudget: number;
}

/** Rough token estimate. Good enough for budgeting a context pack. */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

interface Section {
  heading: string;
  types: MemoryType[];
}

// Order matters: this is the order sections appear in the pack.
const SECTIONS: Section[] = [
  { heading: "Project Facts", types: ["fact"] },
  { heading: "Prior Decisions", types: ["decision"] },
  { heading: "Relevant Memories", types: ["preference", "task", "note"] },
  { heading: "Risks And Constraints", types: ["risk"] },
  { heading: "Open Questions", types: ["open_question"] },
];

function statusFlag(m: RankedMemory): string {
  if (m.status === "disputed") return "⚠ DISPUTED — ";
  if (m.status === "superseded") return "⚠ SUPERSEDED — ";
  if (m.status === "stale" || m.freshness === "stale") return "⚠ STALE — ";
  if (m.freshness === "aging") return "aging — ";
  return "";
}

function sourceLabel(ev: Evidence): string {
  const s = ev.source;
  if (s.uri) return s.uri;
  if (s.title) return s.title;
  return `${s.source_type}:src_${s.id}`;
}

/** Render one memory as a bullet with confidence, freshness flag, and citations. */
function renderMemory(m: RankedMemory, citeIndex: Map<string, number>): string {
  const flag = statusFlag(m);
  const cites = m.evidence.map((ev) => {
    const label = sourceLabel(ev);
    if (!citeIndex.has(label)) citeIndex.set(label, citeIndex.size + 1);
    return `[S${citeIndex.get(label)}]`;
  });
  const meta = `_(mem_${m.id}, ${m.type}, confidence ${m.confidence.toFixed(2)})_`;
  const citeStr = cites.length ? ` ${cites.join(" ")}` : " _(uncited)_";
  return `- ${flag}${m.text} ${meta}${citeStr}`;
}

export function compileContext(db: DB, opts: CompileOptions): CompileResult {
  const tokenBudget = opts.tokenBudget ?? 4000;

  const ranked = search(db, {
    query: opts.task,
    project: opts.project,
    limit: 100,
    weights: opts.weights ?? DEFAULT_CONFIG.ranking,
    halfLifeDays: opts.halfLifeDays ?? DEFAULT_CONFIG.recencyHalfLifeDays,
    now: opts.now,
  });

  // Greedy budget fill in rank order; skip an item if it would overflow but
  // keep scanning so smaller lower-ranked items can still fit.
  const headerOverhead = estimateTokens(
    `# Relevant Context\n\n## Task\n\n${opts.task}\n\n` + SECTIONS.map((s) => `## ${s.heading}\n`).join("") + "## Sources\n",
  );
  let used = headerOverhead;
  const included: RankedMemory[] = [];
  let dropped = 0;

  for (const m of ranked) {
    const cost = estimateTokens(`- ${m.text} (mem_${m.id}, ${m.type}, confidence) [S0]`);
    if (used + cost <= tokenBudget) {
      included.push(m);
      used += cost;
    } else {
      dropped++;
    }
  }

  // Build the document.
  const citeIndex = new Map<string, number>();
  const lines: string[] = ["# Relevant Context", ""];
  lines.push("## Task", "", opts.task, "");
  if (opts.project) lines.push(`_Project scope: ${opts.project}_`, "");

  for (const section of SECTIONS) {
    const items = included.filter((m) => section.types.includes(m.type));
    if (items.length === 0) continue;
    lines.push(`## ${section.heading}`, "");
    for (const m of items) lines.push(renderMemory(m, citeIndex));
    lines.push("");
  }

  // Raw-archive excerpts: surface ingested chats/docs that haven't been
  // distilled into memories yet. Only fills leftover budget.
  const rawLimit = opts.rawLimit ?? 3;
  let rawIncluded = 0;
  if (rawLimit > 0) {
    const rawHits = searchRaw(db, { query: opts.task, project: opts.project, limit: rawLimit });
    const rawLines: string[] = [];
    for (const hit of rawHits) {
      const label = hit.source.uri ?? hit.source.title ?? `src_${hit.source.id}`;
      const snippet = hit.snippet.replace(/\s+/g, " ").trim();
      const cost = estimateTokens(snippet) + 12;
      if (used + cost > tokenBudget) break;
      used += cost;
      if (!citeIndex.has(label)) citeIndex.set(label, citeIndex.size + 1);
      rawLines.push(`- ${snippet} _(${hit.source.source_type})_ [S${citeIndex.get(label)}]`);
      rawIncluded++;
    }
    if (rawLines.length > 0) {
      lines.push("## Relevant Source Excerpts", "");
      lines.push(...rawLines);
      lines.push("");
    }
  }

  // Sources section, numbered to match the [S#] markers.
  lines.push("## Sources", "");
  if (citeIndex.size === 0) {
    lines.push("_No cited sources in this pack._", "");
  } else {
    const ordered = [...citeIndex.entries()].sort((a, b) => a[1] - b[1]);
    for (const [label, n] of ordered) lines.push(`- [S${n}] ${label}`);
    lines.push("");
  }

  lines.push("---", "");
  lines.push(
    `_Compiled by Superman • ${included.length} memories` +
      (rawIncluded > 0 ? ` • ${rawIncluded} source excerpts` : "") +
      ` • ~${used} tokens` +
      (dropped > 0 ? ` • ${dropped} dropped for budget` : "") +
      `. Memory is source-backed and may be stale — verify flagged items._`,
  );

  return {
    markdown: lines.join("\n") + "\n",
    sources: [...citeIndex.keys()],
    includedIds: included.map((m) => m.id),
    droppedForBudget: dropped,
  };
}
