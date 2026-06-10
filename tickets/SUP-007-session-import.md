# SUP-007: Import AI Chat And Session Exports

Type: Story
Priority: Medium
Status: Done

## Progress (2026-06-10)

Done: markdown + JSON/chat-export import; **local Claude Code transcript import** (`--from claude-code`, no export needed); raw-record storage with provenance (uri/timestamp/role); content-hash dedup; secret redaction on ingest; ingested content is searchable (`search --raw`) and feeds context packs. **Extraction → review → approval**: `memory distill` runs raw sources through a heuristic `Extractor` into `proposed` candidates (linked to source evidence, with rationale); `memory review` / `approve` / `reject` is the human gate — only approved candidates become active memory and enter packs.

An **experimental** `claude-web` adapter (Playwright, gated behind `--experimental` + `claude-login`) exists but is untested against live claude.ai.

Follow-ups (separate tickets): an LLM-backed extractor behind the same `Extractor` interface (heuristic is noisy by design); a review UI (SUP-009).

## Context

The original pain comes from valuable agent context being trapped in AI tool sessions. Importing exports is a direct path to portability.

## User Story

As a user switching tools or accounts, I want to import old AI chats so that useful project context survives.

## Acceptance Criteria

- Import markdown transcripts.
- Import JSON transcripts with role/message structure.
- Store original transcripts as raw records.
- Preserve source metadata when available.
- Extract candidate facts, decisions, tasks, and preferences.
- Let users review or approve extracted memories.

## Notes

Do not depend on private vendor APIs for the MVP. File import is enough.
