# SUP-006: Ingest Repository Docs And Git History

Type: Story
Priority: Medium
Status: In Progress

## Progress (2026-06-10)

Done: ingest markdown/text/JSON files and directories via the `files` adapter (covers repo docs, AGENTS.md, CLAUDE.md); stored as raw records with source refs; redaction applied.

Remaining: git commit/metadata ingestion and bounded diff ingestion; directory walking with ignore rules for node_modules/build/secrets (currently top-level files only).

## Context

Project memory should be grounded in source code and git activity, not only chat transcripts.

## User Story

As a developer, I want Superman to ingest repo docs and git history so that agent context reflects the real codebase.

## Acceptance Criteria

- Ingest selected markdown docs.
- Ingest AGENTS.md and CLAUDE.md if present.
- Ingest git commit messages and metadata.
- Optionally ingest diffs within safe limits.
- Store ingested items as raw records.
- Add source references for future memory extraction.

## Notes

Avoid indexing dependency folders, build output, secrets, and large generated files.
