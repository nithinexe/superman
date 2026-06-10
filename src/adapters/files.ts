// File adapter: markdown / text / JSON, including chat-export JSON shapes.
//
// - .md / .txt  → one record per file (title from first heading or filename).
// - .json       → if it looks like a chat export, one record per message;
//                 otherwise one record for the whole file.
// - a directory → its top-level .md/.txt/.json files.

import { readFileSync, readdirSync, statSync } from "node:fs";
import { basename, extname, join } from "node:path";
import type { RawRecord, SourceAdapter } from "../core/ingest.js";

export interface FileAdapterOptions {
  project?: string | null;
}

function firstHeading(md: string): string | null {
  const m = md.match(/^#\s+(.+)$/m);
  return m ? m[1]!.trim() : null;
}

/** Pull a (role, text, timestamp) out of a loosely-typed chat message object. */
function messageToRecord(
  msg: unknown,
  uriBase: string,
  index: number,
  project: string | null,
): RawRecord | null {
  if (!msg || typeof msg !== "object") return null;
  const m = msg as Record<string, unknown>;

  const role = (m.role ?? m.sender ?? m.author ?? m.from) as string | undefined;

  // content can be a string, {text}, or an array of blocks.
  let content = "";
  const raw = m.content ?? m.text ?? m.message ?? m.body;
  if (typeof raw === "string") {
    content = raw;
  } else if (Array.isArray(raw)) {
    content = raw
      .map((b) => (typeof b === "string" ? b : ((b as any)?.text ?? (b as any)?.value ?? "")))
      .filter(Boolean)
      .join("\n");
  } else if (raw && typeof raw === "object") {
    content = String((raw as any).text ?? (raw as any).value ?? "");
  }
  if (!content.trim()) return null;

  const ts = (m.created_at ?? m.timestamp ?? m.create_time ?? m.time) as
    | string
    | number
    | undefined;

  return {
    source_type: "chat",
    uri: `${uriBase}#${index}`,
    title: role ? `${role} message` : `message ${index}`,
    content: role ? `${role}: ${content}` : content,
    timestamp: ts !== undefined ? String(ts) : undefined,
    project,
    meta: { role },
  };
}

/** Find an array of messages inside common export shapes. */
function extractMessages(parsed: unknown): unknown[] | null {
  if (Array.isArray(parsed)) {
    // Either an array of messages, or an array of conversations.
    if (parsed.length > 0 && parsed[0] && typeof parsed[0] === "object") {
      const first = parsed[0] as Record<string, unknown>;
      if ("messages" in first || "chat_messages" in first || "mapping" in first) {
        // array of conversations → flatten
        return parsed.flatMap((c) => extractMessages(c) ?? []);
      }
    }
    return parsed;
  }
  if (parsed && typeof parsed === "object") {
    const o = parsed as Record<string, unknown>;
    if (Array.isArray(o.messages)) return o.messages;
    if (Array.isArray(o.chat_messages)) return o.chat_messages; // claude.ai export
    if (o.mapping && typeof o.mapping === "object") {
      // ChatGPT export: { mapping: { id: { message: {...} } } }
      return Object.values(o.mapping as Record<string, any>)
        .map((n) => n?.message)
        .filter(Boolean);
    }
  }
  return null;
}

function* recordsForFile(path: string, project: string | null): Generator<RawRecord> {
  const ext = extname(path).toLowerCase();
  const text = readFileSync(path, "utf8");

  if (ext === ".json") {
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      // Not valid JSON — fall back to treating it as plain text.
      yield { source_type: "json", uri: path, title: basename(path), content: text, project };
      return;
    }
    const messages = extractMessages(parsed);
    if (messages && messages.length > 0) {
      let i = 0;
      for (const msg of messages) {
        const rec = messageToRecord(msg, path, i++, project);
        if (rec) yield rec;
      }
      return;
    }
    // JSON but not a recognizable chat shape: archive whole.
    yield {
      source_type: "json",
      uri: path,
      title: basename(path),
      content: JSON.stringify(parsed, null, 2),
      project,
    };
    return;
  }

  // markdown / text
  yield {
    source_type: ext === ".md" ? "markdown" : "manual",
    uri: path,
    title: firstHeading(text) ?? basename(path),
    content: text,
    project,
  };
}

export function fileAdapter(paths: string[], opts: FileAdapterOptions = {}): SourceAdapter {
  const project = opts.project ?? null;
  return {
    name: "files",
    describe: () => `files: ${paths.join(", ")}`,
    *records() {
      for (const p of paths) {
        const st = statSync(p);
        if (st.isDirectory()) {
          for (const entry of readdirSync(p)) {
            const full = join(p, entry);
            if (!statSync(full).isFile()) continue;
            if (![".md", ".txt", ".json"].includes(extname(entry).toLowerCase())) continue;
            yield* recordsForFile(full, project);
          }
        } else {
          yield* recordsForFile(p, project);
        }
      }
    },
  };
}
