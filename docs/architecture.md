# Architecture

## Overview

Superman should be built around a durable memory store and a context compiler.

```text
Sources -> Ingestion -> Raw Archive -> Extraction -> Memory Store
                                  \-> Search Index
                                  \-> Knowledge Graph

Task Request -> Retrieval -> Ranking -> Context Compiler -> Agent Context Pack
```

## Components

### 1. Ingestion

Imports data from source systems.

Initial sources:

- Markdown files
- JSON exports
- Git history and diffs
- Repo docs
- Manual `remember` notes
- Claude/Codex session exports if available

Later sources:

- GitHub PRs and issues
- Linear/Jira
- Slack
- Google Docs/Drive
- Browser/chat export extensions

### 2. Raw Archive

Append-only storage of original source records. This is the evidence layer.

Examples:

- Chat transcript
- Commit metadata
- PR description and comments
- Ticket body
- Agent-generated summary
- Manually added note

### 3. Extraction

Turns raw records into structured candidates:

- facts
- decisions
- preferences
- tasks
- entities
- relationships
- risks
- open questions

Extraction should preserve source references and timestamps.

### 4. Memory Store

Stores curated and generated memories. Early MVP can use SQLite.

Memory records should include:

- id
- type
- text
- project scope
- entity links
- evidence links
- created/updated timestamps
- confidence
- freshness
- status: active, stale, superseded, disputed, archived

### 5. Search Index

Provides retrieval over raw records and memory records.

Recommended MVP:

- SQLite FTS for keyword search.
- Optional vector index for semantic search.

Do not require external vector infrastructure for the first version.

### 6. Knowledge Graph

Stores typed relationships between entities.

Examples:

- project uses service
- decision affects repository
- issue blocked_by decision
- chat discussed bug
- file implements feature

The graph can start as relational tables rather than a graph database.

### 7. Context Compiler

Given a task and optional scope, produces a compact markdown context pack.

Compiler responsibilities:

- retrieve relevant memories and records
- rank by relevance, recency, confidence, and project scope
- include citations
- flag stale or contradicted context
- fit within a configurable token budget
- avoid including secrets

### 8. MCP Server

Exposes memory to agents.

Initial tools:

- `search_memory`
- `compile_context`
- `remember`
- `get_decisions`
- `get_recent_work`

## Storage Direction

Start with local SQLite plus a workspace folder:

```text
.superman/
  superman.db
  raw/
  exports/
  context-packs/
```

This keeps the MVP inspectable, portable, and easy to back up.

## Security

Minimum requirements:

- Secret redaction during ingestion.
- Project/client boundaries.
- Local-first default.
- Explicit export/delete commands.
- Source-level permissions before team sync.

## Technical Decision Defaults

- Runtime: TypeScript or Python are both viable. Choose once implementation starts.
- Storage: SQLite for MVP.
- Search: SQLite FTS first, embeddings optional.
- Agent integration: MCP first, markdown context packs second.
- UI: Defer until CLI and MCP loop works.
