# SUP-005: Expose Memory Through MCP

Type: Story
Priority: High
Status: Backlog

## Context

MCP is the most natural interface for Claude Code, Codex, and other agents to request relevant context at runtime.

## User Story

As an AI coding agent, I want to query Superman through MCP so that I can retrieve project memory without requiring the user to paste context manually.

## Acceptance Criteria

- MCP server starts locally.
- Tool `search_memory` is implemented.
- Tool `compile_context` is implemented.
- Tool `remember` is implemented.
- Tool `get_decisions` is implemented.
- Tool `get_recent_work` is implemented.
- Example configuration is documented for at least one agent.

## Notes

Keep the tool surface small. Agents should generally call `compile_context` first, then targeted search tools.
