# CLAUDE.md

This project is called Superman. It is a portable AI work-memory platform for software engineering agents.

## What We Are Building

Superman should let a developer or team keep durable context outside Claude, Codex, Cursor, ChatGPT, and other vendor-specific tools. It ingests chats, codebase activity, tickets, docs, and decisions, then retrieves and compiles only the relevant context for a current task.

## Why It Exists

AI coding agents often fail because they rely on brittle long-context behavior:

- Important details get buried in long chats.
- Context disappears when accounts, emails, or tools change.
- Session summaries become stale or lossy.
- Agents repeat old mistakes because prior decisions are not accessible.
- Tool-specific memory cannot easily move between AI systems.

Superman should make memory portable, inspectable, cited, and reusable.

## Working Model

Think in four layers:

1. Raw archive: original chats, docs, commits, issues, and tool outputs.
2. Semantic index: embedding/search layer for fuzzy recall.
3. Knowledge graph: entities, decisions, facts, tasks, evidence, and relationships.
4. Memory compiler: task-specific context packs for agents.

## MVP Bias

Start local-first:

- Markdown and JSON imports.
- Git/repo ingestion.
- SQLite storage.
- Simple full-text search plus optional vector search.
- MCP server with a small, reliable tool surface.
- Markdown context packs for any agent.

Avoid starting with a broad SaaS dashboard, every integration, or complex team permissions until the core loop works.

## Important Product Standard

Never present memory as unquestionable truth. Memory should be shown with:

- source citation
- timestamp
- confidence
- freshness
- project boundary
- superseded/contradicted status when known

## When Coding Starts

Read the tickets in `tickets/` and update status as work progresses. Record durable technical decisions in `docs/decisions.md`.
