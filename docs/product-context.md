# Product Context

## One-Liner

Portable, source-backed memory for AI software engineering agents.

## User Problem

Developers increasingly do meaningful work with AI agents, but the context created during that work is fragmented and fragile. It lives in Claude chats, Codex sessions, Cursor threads, Slack discussions, GitHub issues, Linear/Jira tickets, PR comments, terminal logs, and local notes.

When a user loses account access, changes companies, switches tools, or starts a new agent session, the working memory often disappears. Even when old context is technically available, agents struggle to retrieve the exact relevant details from long chats.

## Target Users

- Individual developers using multiple AI coding agents.
- Founders and small teams using Claude Code, Codex, Cursor, ChatGPT, and Linear/GitHub.
- Engineering teams that want portable project memory across tools.
- Consultants or contractors who need clean separation between client contexts.

## Core Promise

Your AI work memory belongs to you, survives tool changes, and can be injected into any agent.

## Differentiation

This is not just chat history search. The product should provide:

- Source-backed memories with evidence.
- Project-scoped memory boundaries.
- A knowledge graph of entities, decisions, tasks, files, repos, and people.
- Context compilation for the task at hand.
- MCP and CLI interfaces that agents can use directly.
- Exportable, local-first data.

## Jobs To Be Done

- "When I start a new agent session, give it the relevant history without pasting a giant chat."
- "When I switch from Claude to Codex, preserve my project context."
- "When I ask why we made a decision, show me the source conversation or PR."
- "When memory is stale or contradicted, warn me instead of silently using it."
- "When I leave a company or lose an account, keep my personal/project memory that I am allowed to retain."

## Non-Goals For MVP

- Full enterprise compliance suite.
- Fully automated ingestion from every SaaS tool.
- Perfect autonomous fact extraction.
- A social/team knowledge base.
- Replacing Jira, Linear, GitHub, or docs.

## Open Questions

- Should the MVP be local-only, or local-first with optional hosted sync?
- What import source should be first: Claude Code sessions, Codex sessions, GitHub, Linear, or plain markdown?
- How much automatic memory extraction should happen before human review?
- What is the right pricing wedge: solo developer tool, team memory layer, or enterprise AI governance?
