// Claude Code adapter: read local session transcripts — no export, no scraping.
//
// Claude Code writes one JSONL file per session under
//   ~/.claude/projects/<encoded-cwd>/<session-id>.jsonl
// where <encoded-cwd> is the absolute project path with every non-alphanumeric
// character replaced by "-" (e.g. /Users/sunny/projects/superman →
// -Users-sunny-projects-superman).
//
// Each line is an event; conversational lines have type "user" | "assistant"
// with a { role, content } message. We emit one RawRecord per substantive
// user/assistant turn, skipping tool noise, meta lines, and (by default)
// thinking blocks.

import { existsSync, readFileSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { RawRecord, SourceAdapter } from "../core/ingest.js";

export interface ClaudeCodeOptions {
  /** Project working directory whose sessions to read. Defaults to cwd. */
  projectDir?: string;
  /** Only this session id (filename without .jsonl). */
  sessionId?: string;
  /** ISO date; skip messages older than this. */
  since?: string;
  /** Include assistant "thinking" blocks (default false). */
  includeThinking?: boolean;
  /** Override ~/.claude location (tests). */
  claudeHome?: string;
  project?: string | null;
}

export function encodeProjectDir(absPath: string): string {
  return absPath.replace(/[^a-zA-Z0-9]/g, "-");
}

function projectsRoot(claudeHome?: string): string {
  return join(claudeHome ?? join(homedir(), ".claude"), "projects");
}

/** Resolve the transcript directory for a project working dir. */
export function transcriptDir(opts: ClaudeCodeOptions = {}): string {
  const cwd = opts.projectDir ?? process.cwd();
  return join(projectsRoot(opts.claudeHome), encodeProjectDir(cwd));
}

interface Line {
  type?: string;
  isMeta?: boolean;
  timestamp?: string;
  uuid?: string;
  sessionId?: string;
  gitBranch?: string;
  message?: { role?: string; content?: unknown };
}

/** Extract clean conversational text from a message's content. */
function extractText(content: unknown, includeThinking: boolean): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  const parts: string[] = [];
  for (const block of content) {
    if (!block || typeof block !== "object") continue;
    const b = block as Record<string, unknown>;
    if (b.type === "text" && typeof b.text === "string") parts.push(b.text);
    else if (b.type === "thinking" && includeThinking && typeof b.thinking === "string") {
      parts.push(`[thinking] ${b.thinking}`);
    }
    // tool_use / tool_result / images are intentionally skipped as noise.
  }
  return parts.join("\n").trim();
}

function* recordsFromFile(
  path: string,
  opts: ClaudeCodeOptions,
): Generator<RawRecord> {
  const includeThinking = opts.includeThinking ?? false;
  const since = opts.since ? Date.parse(opts.since) : null;
  const text = readFileSync(path, "utf8");

  for (const raw of text.split("\n")) {
    if (!raw.trim()) continue;
    let line: Line;
    try {
      line = JSON.parse(raw);
    } catch {
      continue;
    }
    if (line.type !== "user" && line.type !== "assistant") continue;
    if (line.isMeta) continue;
    const role = line.message?.role;
    if (role !== "user" && role !== "assistant") continue;

    if (since && line.timestamp && Date.parse(line.timestamp) < since) continue;

    const content = extractText(line.message?.content, includeThinking);
    if (!content) continue;

    const session = line.sessionId ?? "unknown";
    yield {
      source_type: "chat",
      uri: `claude-code:${session}:${line.uuid ?? ""}`,
      title: `${role} @ ${session.slice(0, 8)}`,
      content,
      timestamp: line.timestamp,
      project: opts.project ?? null,
      meta: { role, sessionId: session, gitBranch: line.gitBranch },
    };
  }
}

export function claudeCodeAdapter(opts: ClaudeCodeOptions = {}): SourceAdapter {
  const dir = transcriptDir(opts);
  return {
    name: "claude-code",
    describe: () => `claude-code transcripts in ${dir}`,
    *records() {
      if (!existsSync(dir)) {
        throw new Error(
          `No Claude Code transcripts found at ${dir}. ` +
            `Pass --project-dir to point at the project whose sessions you want.`,
        );
      }
      const files = readdirSync(dir)
        .filter((f) => f.endsWith(".jsonl"))
        .filter((f) => !opts.sessionId || f === `${opts.sessionId}.jsonl`)
        .sort();
      for (const f of files) {
        yield* recordsFromFile(join(dir, f), opts);
      }
    },
  };
}
