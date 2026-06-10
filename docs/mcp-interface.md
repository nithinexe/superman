# MCP Interface

## Goal

Expose portable memory to Claude Code, Codex, Cursor, ChatGPT agents, and custom tools through a small MCP server.

## Initial Tools

### `search_memory`

Search memory and raw evidence.

Input:

```json
{
  "query": "Stripe retry backoff",
  "project": "billing",
  "limit": 10
}
```

Output:

```json
{
  "results": [
    {
      "id": "mem_123",
      "type": "decision",
      "text": "Retries must not duplicate invoice credits.",
      "score": 0.91,
      "sources": ["chat:2026-05-12", "pr:481"]
    }
  ]
}
```

### `compile_context`

Create a task-specific context pack.

Input:

```json
{
  "task": "implement Stripe retry backoff",
  "project": "billing",
  "token_budget": 4000
}
```

Output:

```json
{
  "markdown": "# Relevant Context\n\n...",
  "sources": ["mem_123", "issue:BILL-217"]
}
```

### `remember`

Save a user-approved memory.

Input:

```json
{
  "text": "Billing v2 must preserve legacy webhook signatures until July.",
  "type": "decision",
  "project": "billing",
  "sources": ["manual:2026-06-09"]
}
```

### `get_decisions`

List relevant decisions for a project, repo, feature, or entity.

Input:

```json
{
  "entity": "billing",
  "limit": 20
}
```

### `get_recent_work`

Return recent activity for a project or repo.

Input:

```json
{
  "project": "superman",
  "since": "2026-06-01"
}
```

## Agent Usage Pattern

Agents should call `compile_context` at the start of a task, then call `search_memory` for targeted follow-up questions.

For example:

```text
User asks: "Finish the MCP server."
Agent calls: compile_context({ task: "Finish the MCP server", project: "superman" })
Agent reads generated context.
Agent edits code and runs tests.
Agent calls: remember(...) only when the user or project conventions require a durable note.
```

## Context Pack Format

Use markdown because every agent can consume it.

Recommended sections:

```markdown
# Relevant Context

## Task

## Project Facts

## Prior Decisions

## Relevant Files

## Risks And Constraints

## Open Questions

## Sources
```

## Constraints

- Do not include secrets.
- Do not include unrelated client/project memory.
- Prefer cited memory over uncited memory.
- Flag stale or disputed information.
- Keep within the requested token budget.
