# Roadmap

## Phase 0: Planning Workspace

- Define product context.
- Define architecture.
- Define memory model.
- Create Jira-style tickets.
- Decide MVP interface.

Status: In progress.

## Phase 1: Local Memory Core

- Initialize local workspace storage.
- Add raw source archive.
- Add memory schema.
- Add manual `remember` command.
- Add keyword search.
- Add context pack compiler.

Success criteria:

- A user can save memories locally.
- A user can search them.
- A user can compile a cited markdown context pack for a task.

## Phase 2: Repo And Session Ingestion

- Ingest repo docs and selected source files.
- Ingest git commits and diffs.
- Import markdown/json chat exports.
- Extract facts, decisions, tasks, and entities.

Success criteria:

- A new agent session can receive useful project context without manual copy/paste.

## Phase 3: MCP Server

- Expose `search_memory`.
- Expose `compile_context`.
- Expose `remember`.
- Expose `get_decisions`.
- Expose `get_recent_work`.

Success criteria:

- Claude Code or Codex can call the MCP server during a task.

## Phase 4: Memory Hygiene

- Add stale memory detection.
- Add duplicate detection.
- Add contradiction surfacing.
- Add secret redaction.
- Add review/edit workflow.

Success criteria:

- Users can trust and maintain the memory store over time.

## Phase 5: Integrations

- GitHub.
- Linear/Jira.
- Slack.
- Browser/chat export.
- Optional hosted sync.

Success criteria:

- Teams can preserve AI work memory across common engineering tools.
