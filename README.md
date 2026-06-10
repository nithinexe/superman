# Superman

Portable, source-backed memory for AI software engineering agents.

This project explores a context and memory management platform that preserves useful work context outside any single AI vendor account. It should let a developer or team ingest AI chats, repo activity, tickets, docs, and decisions, then expose the right context to Claude Code, Codex, Cursor, ChatGPT, or custom agents through MCP, CLI, and generated context packs.

## Problem

AI coding tools often trap valuable context in vendor-specific chats and sessions. If an account is lost, a company email is revoked, or a team changes tools, the accumulated working memory disappears. Even when the context still exists, agents struggle with long chats, stale summaries, duplicated facts, and poor retrieval.

## Product Thesis

The durable unit should not be the chat. It should be a source-backed work graph:

- Raw records stay archived and searchable.
- Important facts, decisions, tasks, and entities are distilled into structured memory.
- Every memory points back to evidence.
- Agents receive small, task-specific context packs instead of huge chat dumps.

## Core Workflow

```bash
memory init
memory ingest ./repo
memory import claude-export.zip
memory remember "Billing v2 must preserve legacy webhook signatures until July."
memory compile "implement Stripe retry backoff"
```

The compiled output should be short, cited, and directly usable by an AI agent.

## Repository Map

- [AGENTS.md](AGENTS.md): Instructions for Codex and other coding agents.
- [CLAUDE.md](CLAUDE.md): Instructions for Claude Code.
- [docs/product-context.md](docs/product-context.md): Product framing and positioning.
- [docs/architecture.md](docs/architecture.md): Proposed system architecture.
- [docs/memory-model.md](docs/memory-model.md): Data model for memories, evidence, entities, and tasks.
- [docs/mcp-interface.md](docs/mcp-interface.md): MCP tool surface and integration model.
- [docs/roadmap.md](docs/roadmap.md): Phased implementation roadmap.
- [tickets/README.md](tickets/README.md): Backlog structure.
- [tickets/](tickets): Jira-style issues for implementation.

## Current Status

Local memory core implemented (SUP-001–004): a TypeScript CLI over SQLite/FTS5 with
`init`, `remember` (secret-redacting), `search` (ranked), `show`, and `compile`
(cited, budgeted context packs).

Adapter-based ingestion (SUP-007 done; SUP-006 partial): `memory import` from files,
JSON/chat exports, and **local Claude Code transcripts** (no export needed); content
is deduped, redacted, searchable (`search --raw`), and feeds context packs. An
experimental, opt-in `claude-web` Playwright adapter exists for claude.ai web chats.

Distillation + review: `memory distill` extracts candidate memories (heuristic,
swappable for an LLM) into a `proposed` state; `memory review` / `approve` / `reject`
is the human gate — only approved memories enter context packs.

Run `npm install && npm test` (44 tests). Next: git-history ingestion (SUP-006),
an LLM extractor, and the MCP server (SUP-005).
