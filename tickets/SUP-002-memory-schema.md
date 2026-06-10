# SUP-002: Define SQLite Schema For Raw Records And Memories

Type: Task
Priority: High
Status: Done

## Context

Superman needs durable local storage for raw source records, memory records, entities, relationships, and evidence links.

## User Story

As an agent or CLI user, I want memories to be stored with source citations so that retrieved context is trustworthy.

## Acceptance Criteria

- SQLite schema includes raw records.
- SQLite schema includes memory records.
- SQLite schema includes evidence/source links.
- SQLite schema includes entities and relationships.
- Memory status supports active, stale, superseded, disputed, and archived.
- Created and updated timestamps are tracked.
- Basic migrations are supported.

## Notes

Keep schema explicit and simple. A graph database is not needed for the MVP.
