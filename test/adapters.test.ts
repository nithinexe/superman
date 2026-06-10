import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { fileAdapter } from "../src/adapters/files.js";
import { claudeCodeAdapter, encodeProjectDir } from "../src/adapters/claudeCode.js";
import type { RawRecord } from "../src/core/ingest.js";

function collect(adapter: ReturnType<typeof fileAdapter>): RawRecord[] {
  return [...(adapter.records() as Iterable<RawRecord>)];
}

describe("fileAdapter", () => {
  it("reads a markdown file as one record with a heading title", () => {
    const dir = mkdtempSync(join(tmpdir(), "sm-files-"));
    const f = join(dir, "notes.md");
    writeFileSync(f, "# Billing Notes\n\nRetries use exponential backoff.");
    const recs = collect(fileAdapter([f]));
    expect(recs).toHaveLength(1);
    expect(recs[0]!.title).toBe("Billing Notes");
    expect(recs[0]!.source_type).toBe("markdown");
  });

  it("expands a chat-export JSON into per-message records", () => {
    const dir = mkdtempSync(join(tmpdir(), "sm-files-"));
    const f = join(dir, "export.json");
    writeFileSync(
      f,
      JSON.stringify({
        messages: [
          { role: "user", content: "How do we handle Stripe retries?" },
          { role: "assistant", content: "Use exponential backoff capped at 5 attempts." },
        ],
      }),
    );
    const recs = collect(fileAdapter([f]));
    expect(recs).toHaveLength(2);
    expect(recs[0]!.content).toContain("user:");
    expect(recs[1]!.content).toContain("backoff");
  });

  it("handles ChatGPT-style mapping exports", () => {
    const dir = mkdtempSync(join(tmpdir(), "sm-files-"));
    const f = join(dir, "chatgpt.json");
    writeFileSync(
      f,
      JSON.stringify({
        mapping: {
          n1: { message: { author: { role: "user" }, content: "hello there friend" } },
        },
      }),
    );
    const recs = collect(fileAdapter([f]));
    expect(recs.length).toBeGreaterThanOrEqual(1);
  });
});

describe("claudeCodeAdapter", () => {
  it("encodes project dirs the way Claude Code does", () => {
    expect(encodeProjectDir("/Users/sunny/projects/superman")).toBe("-Users-sunny-projects-superman");
  });

  it("emits user/assistant text and skips meta + tool noise + thinking", () => {
    const home = mkdtempSync(join(tmpdir(), "sm-cc-"));
    const projectDir = "/Users/sunny/projects/demo";
    const dir = join(home, "projects", encodeProjectDir(projectDir));
    mkdirSync(dir, { recursive: true });

    const lines = [
      { type: "system", subtype: "init", content: "boot" },
      { type: "user", isMeta: true, message: { role: "user", content: "<meta>" }, uuid: "m0" },
      { type: "user", message: { role: "user", content: "Implement Stripe retry backoff" }, uuid: "u1", sessionId: "sess1234", timestamp: "2026-06-09T10:00:00Z" },
      {
        type: "assistant",
        uuid: "a1",
        sessionId: "sess1234",
        timestamp: "2026-06-09T10:00:05Z",
        message: {
          role: "assistant",
          content: [
            { type: "thinking", thinking: "secret reasoning" },
            { type: "text", text: "I'll add exponential backoff." },
            { type: "tool_use", name: "Edit", input: {} },
          ],
        },
      },
      {
        type: "user",
        uuid: "u2",
        sessionId: "sess1234",
        message: { role: "user", content: [{ type: "tool_result", content: "ok" }] },
      },
    ];
    writeFileSync(join(dir, "sess1234.jsonl"), lines.map((l) => JSON.stringify(l)).join("\n"));

    const adapter = claudeCodeAdapter({ projectDir, claudeHome: home });
    const recs = [...(adapter.records() as Iterable<RawRecord>)];

    // user turn + assistant text only.
    expect(recs).toHaveLength(2);
    const contents = recs.map((r) => r.content);
    expect(contents[0]).toContain("Implement Stripe retry backoff");
    expect(contents[1]).toContain("exponential backoff");
    expect(contents.join(" ")).not.toContain("secret reasoning"); // thinking excluded
    expect(recs[0]!.uri).toContain("claude-code:sess1234:");
  });

  it("respects --since", () => {
    const home = mkdtempSync(join(tmpdir(), "sm-cc-"));
    const projectDir = "/x/y";
    const dir = join(home, "projects", encodeProjectDir(projectDir));
    mkdirSync(dir, { recursive: true });
    const lines = [
      { type: "user", message: { role: "user", content: "old message here" }, uuid: "u1", sessionId: "s", timestamp: "2026-01-01T00:00:00Z" },
      { type: "user", message: { role: "user", content: "new message here" }, uuid: "u2", sessionId: "s", timestamp: "2026-06-01T00:00:00Z" },
    ];
    writeFileSync(join(dir, "s.jsonl"), lines.map((l) => JSON.stringify(l)).join("\n"));
    const recs = [...(claudeCodeAdapter({ projectDir, claudeHome: home, since: "2026-03-01" }).records() as Iterable<RawRecord>)];
    expect(recs).toHaveLength(1);
    expect(recs[0]!.content).toContain("new message");
  });
});
