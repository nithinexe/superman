# Memory Model

## Memory Types

### Fact

A durable statement about a project, system, person, workflow, or preference.

Example:

```text
Project Phoenix uses Supabase Auth and Stripe Billing.
```

### Decision

A choice that was made, with rationale and consequences.

Example:

```text
Decision: Use RLS policies instead of API-only authorization for tenant data.
Rationale: Keeps authorization close to data access and reduces API bypass risk.
```

### Preference

A user or team preference that should guide future work.

Example:

```text
Sunny prefers concise, direct engineering prose.
```

### Task

A planned, active, blocked, or completed unit of work.

Example:

```text
Implement MCP tool for task-specific context compilation.
```

### Entity

A named object in the work graph.

Examples:

- project
- repo
- file
- service
- person
- team
- customer
- ticket
- PR
- chat

### Relationship

A typed edge between entities.

Examples:

```text
Project -> uses -> Service
Decision -> affects -> Repo
Ticket -> blocked_by -> Decision
File -> implements -> Feature
Chat -> discussed -> Bug
```

## Suggested Schema

### Memory

```json
{
  "id": "mem_123",
  "type": "decision",
  "text": "Use SQLite for the MVP memory store.",
  "scope": {
    "workspace": "superman",
    "project": "superman"
  },
  "entities": ["project:superman", "component:storage"],
  "evidence": ["source:docs/architecture.md"],
  "confidence": 0.9,
  "freshness": "current",
  "status": "active",
  "created_at": "2026-06-09T00:00:00Z",
  "updated_at": "2026-06-09T00:00:00Z"
}
```

### Evidence

```json
{
  "id": "src_123",
  "source_type": "markdown",
  "uri": "docs/architecture.md",
  "title": "Architecture",
  "excerpt": "Start with local SQLite plus a workspace folder.",
  "timestamp": "2026-06-09T00:00:00Z"
}
```

### Context Pack

```json
{
  "task": "implement search_memory",
  "token_budget": 4000,
  "sections": [
    "project_facts",
    "prior_decisions",
    "relevant_files",
    "risks",
    "sources"
  ]
}
```

## Ranking Signals

- task relevance
- source recency
- memory confidence
- project scope match
- user pinning or manual curation
- contradiction/staleness penalties
- source trust level

## Memory Hygiene

The platform should regularly identify:

- duplicate memories
- memories without evidence
- stale memories
- contradictory memories
- low-confidence extractions
- sensitive content that should be redacted

## Critical Rule

Memory must never be treated as hidden model intuition. The user should be able to inspect why a context item was retrieved and where it came from.
