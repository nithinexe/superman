# SUP-009: Build Memory Review Interface

Type: Story
Priority: Low
Status: Backlog

## Context

CLI is enough for the first loop, but users will eventually need a better way to browse, edit, approve, and delete memories.

## User Story

As a user, I want to review extracted memories and evidence in a UI so that I can maintain a trustworthy memory store.

## Acceptance Criteria

- List memories by project, type, status, and recency.
- Show evidence for a memory.
- Edit memory text and metadata.
- Archive or delete memories.
- Mark memories as disputed or superseded.
- Search memories and raw records.

## Notes

Do not start here. Build after the CLI and MCP loop is proven.

A CLI review flow already exists (`memory review` / `approve` / `reject`, SUP-007) covering list-with-evidence and approve/reject for proposed candidates. This ticket remains for the richer UI: editing metadata, disputing/superseding, and browsing by status/type/recency.
