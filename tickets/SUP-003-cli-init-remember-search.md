# SUP-003: Build Initial CLI Commands

Type: Story
Priority: High
Status: Done

## Context

The CLI is the fastest way to validate the core memory loop before adding MCP or UI.

## User Story

As a developer, I want to initialize memory, save notes, and search memory from the terminal.

## Acceptance Criteria

- `memory init` creates local storage.
- `memory remember <text>` stores a manual memory.
- `memory search <query>` returns relevant memories with source IDs.
- `memory show <id>` displays full memory details and evidence.
- Commands fail clearly when no workspace exists.
- CLI output is readable by humans and optionally JSON-formatted.

## Notes

Manual memory can be the first source type. Automatic extraction can come later.
