# Decisions

Record durable product and technical decisions here.

## 2026-06-09: Start Local-First

Decision: The MVP should start as a local-first developer tool rather than a hosted SaaS.

Rationale: The core value is portable, inspectable memory. Local storage keeps the first version easier to trust, test, export, and back up.

Implications:

- Use SQLite or a simple local store first.
- Add hosted sync and team permissions later.
- Prioritize CLI, MCP, and markdown context packs before web UI.

## 2026-06-09: Source-Backed Memory Is Required

Decision: Memories should include citations back to raw source records whenever possible.

Rationale: Developers need to trust why a memory was retrieved, especially when it affects code or architecture decisions.

Implications:

- Raw archive is a core layer, not an optional feature.
- Context packs should include sources.
- Uncited memories should be labeled as manual or low-confidence.

## 2026-06-09: Do Not Build A Giant Prompt Store

Decision: The system should compile small context packs instead of dumping large histories into agents.

Rationale: Long-context performance is unreliable for precise software engineering. Retrieval and ranking should narrow context before the model sees it.

Implications:

- Build ranking and context compilation early.
- Keep token budgets explicit.
- Treat context pack quality as a core product metric.

## 2026-06-09: Runtime Is TypeScript + Node With better-sqlite3

Decision: Implement the MVP as a TypeScript/Node CLI using `better-sqlite3` and SQLite FTS5.

Rationale: One language spans the CLI, the (coming) MCP server, and a future web UI; the MCP reference SDK and our target agents (Claude Code, Codex, Cursor) live in the JS ecosystem; `better-sqlite3` is synchronous, which keeps a local CLI simple and tests fast; `npx`/`memory` distribution is trivial.

Implications:

- The CLI and MCP server are thin adapters over a shared `src/core/` module — `remember`, `search`, `compile`, `getMemory` are called identically from both.
- Module system is ESM with NodeNext resolution (relative imports carry `.js`).
- SQLite FTS5 external-content tables mirror `memories`/`sources`, kept in sync by triggers.

## 2026-06-09: Ranking Is A Transparent Weighted Sum

Decision: Rank retrieved memories with an explicit, config-tunable weighted sum rather than an opaque model score.

Formula (weights in `.superman/config.json`): `0.40·relevance + 0.20·recency + 0.15·confidence + 0.15·scope + 0.10·pinned − stale/disputed penalties`. Relevance is BM25 min-max normalized over the candidate set; recency is exponential decay (30-day half-life); superseded memories are hidden by default.

Rationale: Per the product standard, retrieval must be inspectable — a user should be able to see *why* a memory surfaced. A weighted sum is auditable, unit-testable, and works on day one with zero embeddings (a vector signal can be added later as another term).

Implications:

- Ranking has dedicated unit tests (pinned boost, recency decay, status penalties).
- Project scope is a hard filter *and* a soft signal: a scoped query never leaks other projects, and global (project-less) memories score partially.
- Keyword search has no stemming yet, so `retry` ≠ `retries`; stemming/embeddings are a known follow-up.

## 2026-06-10: Ingestion Is Adapter-Based

Decision: All ingestion flows through a single `SourceAdapter` interface and one `ingest()` pipeline. Each source — files, Claude Code transcripts, vendor exports, the experimental claude.ai web adapter — is just an adapter that yields normalized `RawRecord`s. The pipeline owns content-hash dedup, secret redaction, and writing to the raw archive.

Rationale: Adding a source should mean adding one adapter, not touching storage/dedup/redaction. This also unifies entry points — both `remember` and `import` create `sources` rows the same way, so redaction can never be bypassed.

Implications:

- Ingested raw records are retrievable (`searchRaw`, `search --raw`) and surface in context packs as a "Relevant Source Excerpts" section, even before distillation into memories.
- Dedup is idempotent: re-importing the same session adds nothing.

## 2026-06-10: Prefer Local Files Over Scraping; claude.ai Web Is Experimental + Opt-In

Decision: For coding-agent history (Claude Code, and later Cursor/Codex), read the **local on-disk transcripts** — no export, no scraping. The Claude Code adapter reads `~/.claude/projects/<encoded-cwd>/*.jsonl` directly. A Playwright-based `claude-web` adapter exists only for chats that live solely in the claude.ai web app; it is **off by default, gated behind `--experimental` + an assisted `claude-login`, and uses the user's own authenticated session**.

Rationale: Local transcripts are complete, structured, and carry zero ToS risk. Browser automation against claude.ai is fragile (undocumented internal API), may conflict with Anthropic's Terms of Service, and can't be relied upon — so it must be an explicit, user-driven opt-in, never the default path. Superman never reads or stores credentials; the user logs in themselves and we persist only the resulting session state locally.

Implications:

- `claude-web` is untested against live claude.ai and its endpoint shapes are isolated for easy repair.
- No private vendor API is a hard dependency of the MVP (per SUP-007).

## 2026-06-10: Extraction Is Heuristic-First, Behind A Human Review Gate

Decision: Raw sources are distilled into memories through a swappable `Extractor` interface. The MVP ships a heuristic (marker-pattern) extractor — no LLM — and every extracted memory lands as status `proposed`, invisible to search/compile until a human approves it via `memory review` / `approve` / `reject`.

Rationale: Per the product principles, "perfect autonomous fact extraction" is a non-goal and stale/wrong memory must never silently enter context. A transparent heuristic is inspectable and dependency-free; the review gate guarantees only human-approved facts become active memory. An LLM extractor can later implement the same interface without touching the pipeline or review flow.

Implications:

- New status `proposed`; `search`/`compile` exclude it by default (`includeProposed` opt-in).
- Distillation is idempotent: a `sources.distilled` flag means each source is processed once; candidates also dedup against existing memory text.
- Approval raises confidence to ≥0.75 (human-vetted); rejection archives (kept for audit), so re-distilling won't resurface it.
- The heuristic is deliberately noisy — it favors recall and leans on the human gate. Precision is the LLM extractor's job.
