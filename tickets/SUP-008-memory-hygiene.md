# SUP-008: Add Memory Hygiene Checks

Type: Story
Priority: Medium
Status: Backlog

## Context

Memory systems fail when they accumulate stale, duplicate, sensitive, or contradictory information.

## User Story

As a user, I want Superman to identify questionable memory so that agents do not rely on bad context.

## Acceptance Criteria

- Detect likely duplicate memories.
- Flag memories without evidence.
- Flag stale memories based on age and source updates.
- Surface contradictory memories for review.
- Redact common secret patterns during ingestion.
- Provide commands to archive, supersede, or dispute a memory.

## Notes

This does not need to be perfect. The MVP should make memory hygiene visible and reviewable.
