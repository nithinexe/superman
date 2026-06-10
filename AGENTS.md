# AGENTS.md

This repository is the planning and implementation workspace for "Superman", a portable memory/context layer for AI software engineering agents.

## Project Goal

Build a local-first platform that preserves useful AI work context outside vendor chat accounts and exposes task-specific context to coding agents through MCP, CLI, and generated context packs.

## Product Principles

- Source-backed memory beats unsourced summaries.
- Small compiled context packs beat giant prompt stuffing.
- Project boundaries and permissions are first-class.
- Users must be able to inspect, edit, export, and delete memory.
- Stale or contradictory memory must be visible, not silently hidden.
- Local-first is preferred for the MVP; hosted/team sync can come later.

## Engineering Guidance

- Keep early implementation simple and inspectable.
- Prefer plain files, SQLite, and explicit schemas before introducing distributed infrastructure.
- Build the ingestion, search, and context compilation loop before polishing UI.
- Every generated memory should retain evidence links to raw source records.
- Avoid storing secrets. Add redaction before broad ingestion.
- Write tests around memory ranking, context compilation, and stale/contradictory facts.

## Expected Interfaces

- CLI commands for local workflows.
- MCP server tools for Claude Code, Codex, Cursor, and custom agents.
- Markdown context-pack generation for tools without MCP.
- Optional web UI later for browsing memory, sources, and graph relationships.

## Useful Commands

Stack: TypeScript + Node, `better-sqlite3`, SQLite FTS5. Core lives in `src/core/`; the CLI in `src/cli/` is a thin adapter over it.

```bash
npm install          # install deps
npm test             # run vitest suite
npm run typecheck    # tsc --noEmit
npm run build        # compile to dist/
npm run dev -- <cmd> # run the CLI via tsx, e.g. npm run dev -- search "stripe"
```

CLI (after `npm run build`, via `node dist/index.js <cmd>`, or `npm run dev -- <cmd>`):

```bash
memory init [dir] --project <name>
memory remember "<text>" --type decision --project billing --source chat:.. pr:481
memory search "<query>" --project billing --raw --json
memory show mem_12
memory compile "<task>" --budget 4000 --save

# Ingestion (adapter-based; populates the raw archive, dedups, redacts)
memory import ./docs notes.md export.json          # files (md/txt/json/chat-export)
memory import --from claude-code --project-dir .   # local Claude Code transcripts (no export)
memory import --from claude-code --dry-run         # preview without writing
# Experimental, opt-in, ToS-sensitive — claude.ai web chats only:
memory claude-login                                # assisted login, saves session
memory import --from claude-web --experimental --limit 20

# Distillation: raw sources -> proposed candidates -> human review -> active memory
memory distill --project superman                  # extract candidates (heuristic)
memory distill --dry-run                            # preview without writing
memory review                                       # list candidates + evidence
memory approve mem_4 mem_5      # or: memory approve --all
memory reject  mem_1            # or: memory reject  --all
```

Distillation populates `proposed` memories only; `search`/`compile` ignore them until approved. Approving makes a candidate `active` (confidence ≥0.75); rejecting archives it. The extractor is heuristic (marker-based) and swappable for an LLM extractor via the `Extractor` interface in `src/core/extract.ts`.

Workspace data lives in `.superman/` (gitignored): `superman.db`, `raw/`, `exports/`, `context-packs/`, `config.json`.

## Agent Behavior

- Before implementation, read [docs/product-context.md](docs/product-context.md), [docs/architecture.md](docs/architecture.md), and relevant tickets.
- Treat files in [tickets](tickets) as the source of implementation tasks.
- Keep changes scoped to the active ticket unless the user asks for broader work.
- When decisions are made, update [docs/decisions.md](docs/decisions.md).
