# SUP-001: Bootstrap Local Memory Workspace

Type: Task
Priority: High
Status: Done

## Context

The project needs a runnable starting point for local-first development. Before building ingestion or MCP, define the basic repository structure, package/runtime choice, and local workspace layout.

## User Story

As a developer, I want to initialize a local Superman workspace so that memory data can be stored outside vendor-specific AI tools.

## Acceptance Criteria

- A runtime and package manager are selected.
- A command can initialize `.superman/`.
- `.superman/` contains a database location and folders for raw records, exports, and context packs.
- The initialized workspace is documented.
- Generated local data is excluded from git.

## Notes

Default recommendation: TypeScript CLI with SQLite, unless implementation context suggests Python is better.
