// CLI: a thin adapter over the memory core. Both this and the (future) MCP
// server call the same core functions.

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { Command } from "commander";

import {
  initWorkspace,
  loadConfig,
  NoWorkspaceError,
  requireWorkspace,
  type WorkspacePaths,
} from "../core/config.js";
import { openDatabase, type DB } from "../core/db.js";
import { compileContext } from "../core/compile.js";
import { getMemory, remember } from "../core/memory.js";
import { search, searchRaw } from "../core/search.js";
import { ingest, type SourceAdapter } from "../core/ingest.js";
import { distill } from "../core/distill.js";
import { heuristicExtractor } from "../core/extract.js";
import {
  approveAll,
  approveCandidate,
  countCandidates,
  listCandidates,
  rejectAll,
  rejectCandidate,
} from "../core/review.js";
import { fileAdapter } from "../adapters/files.js";
import { claudeCodeAdapter } from "../adapters/claudeCode.js";
import { claudeWebAdapter, claudeWebLogin } from "../adapters/claudeWeb.js";
import { MEMORY_TYPES, type MemoryType } from "../core/types.js";
import { formatMemory, formatSearchResults } from "./format.js";

function openWorkspaceDb(): { db: DB; paths: WorkspacePaths } {
  const paths = requireWorkspace();
  return { db: openDatabase(paths.db), paths };
}

function parseMemoryType(value: string): MemoryType {
  if (!MEMORY_TYPES.includes(value as MemoryType)) {
    throw new Error(`Invalid --type "${value}". Expected one of: ${MEMORY_TYPES.join(", ")}`);
  }
  return value as MemoryType;
}

export function buildProgram(): Command {
  const program = new Command();
  program
    .name("memory")
    .description("Superman — portable, source-backed memory for AI coding agents.")
    .version("0.1.0");

  // ---- init ---------------------------------------------------------------
  program
    .command("init")
    .description("Initialize a local .superman/ workspace.")
    .argument("[dir]", "directory to initialize in", ".")
    .option("-p, --project <name>", "default project for this workspace")
    .option("--json", "output JSON")
    .action((dir: string, opts: { project?: string; json?: boolean }) => {
      const { paths, created } = initWorkspace(dir, {
        defaultProject: opts.project ?? null,
      });
      // Ensure the DB + migrations exist immediately.
      openDatabase(paths.db).close();
      if (opts.json) {
        console.log(JSON.stringify({ created, root: paths.root }, null, 2));
      } else {
        console.log(
          `${created ? "Initialized" : "Workspace already present at"} ${paths.root}`,
        );
        console.log(`  db:            ${paths.db}`);
        console.log(`  raw archive:   ${paths.raw}`);
        console.log(`  context-packs: ${paths.contextPacks}`);
        if (opts.project) console.log(`  default project: ${opts.project}`);
      }
    });

  // ---- remember -----------------------------------------------------------
  program
    .command("remember")
    .description("Save a memory.")
    .argument("<text...>", "the memory text")
    .option("-t, --type <type>", `memory type (${MEMORY_TYPES.join("|")})`, "note")
    .option("-p, --project <name>", "project scope")
    .option("-s, --source <ref...>", "evidence source ref(s), e.g. chat:2026-05-12 pr:481")
    .option("-c, --confidence <n>", "confidence 0..1", parseFloat)
    .option("--pin", "pin this memory (boosts ranking)")
    .option("--json", "output JSON")
    .action((textParts: string[], opts) => {
      const { db, paths } = openWorkspaceDb();
      const config = loadConfig(paths);
      const type = parseMemoryType(opts.type);
      const { memory, redactions } = remember(db, {
        text: textParts.join(" "),
        type,
        project: opts.project ?? config.defaultProject,
        sourceRefs: opts.source,
        confidence: opts.confidence,
        pinned: Boolean(opts.pin),
      });
      db.close();

      if (opts.json) {
        console.log(JSON.stringify({ memory, redactions }, null, 2));
      } else {
        console.log(`Saved mem_${memory.id} [${memory.type}]`);
        if (redactions.length > 0) {
          console.log(`  redacted ${redactions.length} secret(s): ${[...new Set(redactions)].join(", ")}`);
        }
      }
    });

  // ---- search -------------------------------------------------------------
  program
    .command("search")
    .description("Search memories, ranked by relevance.")
    .argument("<query...>", "search query")
    .option("-p, --project <name>", "limit to a project scope")
    .option("-l, --limit <n>", "max results", (v) => parseInt(v, 10), 10)
    .option("--include-archived", "include archived memories")
    .option("--raw", "also search the raw archive (ingested sources)")
    .option("--json", "output JSON")
    .action((queryParts: string[], opts) => {
      const { db, paths } = openWorkspaceDb();
      const config = loadConfig(paths);
      const results = search(db, {
        query: queryParts.join(" "),
        project: opts.project ?? config.defaultProject,
        limit: opts.limit,
        includeArchived: Boolean(opts.includeArchived),
        weights: config.ranking,
        halfLifeDays: config.recencyHalfLifeDays,
      });
      db.close();

      let raw: ReturnType<typeof searchRaw> = [];
      if (opts.raw) {
        const r = openDatabase(paths.db);
        raw = searchRaw(r, {
          query: queryParts.join(" "),
          project: opts.project ?? config.defaultProject,
          limit: opts.limit,
        });
        r.close();
      }

      if (opts.json) {
        console.log(JSON.stringify(opts.raw ? { results, raw } : results, null, 2));
      } else {
        console.log(formatSearchResults(results));
        if (opts.raw) {
          console.log("\n--- Raw archive ---");
          if (raw.length === 0) console.log("No matching raw records.");
          for (const h of raw) {
            const ref = h.source.uri ?? h.source.title ?? `src_${h.source.id}`;
            console.log(`src_${h.source.id} [${h.source.source_type}] ${ref}`);
            console.log(`  ${h.snippet.replace(/\s+/g, " ").trim()}`);
          }
        }
      }
    });

  // ---- show ---------------------------------------------------------------
  program
    .command("show")
    .description("Show full details and evidence for a memory.")
    .argument("<id>", "memory id (e.g. 12 or mem_12)")
    .option("--json", "output JSON")
    .action((rawId: string, opts: { json?: boolean }) => {
      const { db } = openWorkspaceDb();
      const id = parseInt(rawId.replace(/^mem_/, ""), 10);
      if (Number.isNaN(id)) {
        db.close();
        throw new Error(`Invalid memory id: "${rawId}"`);
      }
      const found = getMemory(db, id);
      db.close();
      if (!found) {
        throw new Error(`No memory found with id ${id}.`);
      }
      if (opts.json) {
        console.log(JSON.stringify(found, null, 2));
      } else {
        console.log(formatMemory(found.memory, found.evidence));
      }
    });

  // ---- import -------------------------------------------------------------
  program
    .command("import")
    .description("Ingest sources into the raw archive (files, Claude Code transcripts, exports).")
    .argument("[paths...]", "files/dirs to import (for --from files)")
    .option(
      "-f, --from <adapter>",
      "source adapter: files | claude-code | claude-export",
      "files",
    )
    .option("-p, --project <name>", "project scope to tag records with")
    .option("--session <id>", "(claude-code) only this session id")
    .option("--project-dir <dir>", "(claude-code) project working dir to read sessions for")
    .option("--since <iso>", "(claude-code) skip messages older than this date")
    .option("--include-thinking", "(claude-code) include assistant thinking blocks")
    .option("--limit <n>", "(claude-web) max conversations to pull", (v) => parseInt(v, 10))
    .option("--experimental", "allow experimental adapters (claude-web)")
    .option("--dry-run", "report what would be ingested without writing")
    .option("--json", "output JSON")
    .action(async (paths: string[], opts) => {
      const { db, paths: ws } = openWorkspaceDb();
      const config = loadConfig(ws);
      const project = opts.project ?? config.defaultProject;

      let adapter: SourceAdapter;
      switch (opts.from) {
        case "files":
        case "claude-export":
          if (paths.length === 0) {
            db.close();
            throw new Error(`--from ${opts.from} needs at least one file or directory path.`);
          }
          adapter = fileAdapter(paths, { project });
          break;
        case "claude-code":
          adapter = claudeCodeAdapter({
            projectDir: opts.projectDir,
            sessionId: opts.session,
            since: opts.since,
            includeThinking: Boolean(opts.includeThinking),
            project,
          });
          break;
        case "claude-web":
          if (!opts.experimental) {
            db.close();
            throw new Error(
              "claude-web is experimental and may be subject to claude.ai's Terms of Service. " +
                "Run `memory claude-login` first, then pass --experimental to proceed.",
            );
          }
          adapter = claudeWebAdapter({
            authFile: join(ws.root, "auth", "claude-web.json"),
            limit: opts.limit,
            project,
          });
          break;
        default:
          db.close();
          throw new Error(`Unknown --from "${opts.from}". Expected: files | claude-code | claude-export`);
      }

      const stats = await ingest(db, adapter, { project, dryRun: Boolean(opts.dryRun) });
      db.close();

      if (opts.json) {
        console.log(JSON.stringify(stats, null, 2));
      } else {
        const verb = opts.dryRun ? "Would ingest" : "Ingested";
        console.log(`${verb} from ${adapter.name}${adapter.describe ? ` (${adapter.describe()})` : ""}`);
        console.log(`  seen:       ${stats.seen}`);
        console.log(`  added:      ${stats.added}`);
        console.log(`  duplicates: ${stats.skippedDuplicate}`);
        if (stats.skippedShort > 0) console.log(`  too short:  ${stats.skippedShort}`);
        if (stats.redactedSecrets > 0) console.log(`  redacted:   ${stats.redactedSecrets} secret(s)`);
      }
    });

  // ---- claude-login (experimental) ---------------------------------------
  program
    .command("claude-login")
    .description("[experimental] Open a browser to log into claude.ai and save the session for import.")
    .action(async () => {
      const ws = requireWorkspace();
      const authFile = join(ws.root, "auth", "claude-web.json");
      console.error(
        "Opening a browser. Log into claude.ai in the window; the session will be saved when detected.\n" +
          "Note: automated access to claude.ai may be subject to Anthropic's Terms of Service — use your own account.",
      );
      await claudeWebLogin(authFile);
      console.error(`Saved session to ${authFile}. You can now run: memory import --from claude-web --experimental`);
    });

  // ---- compile ------------------------------------------------------------
  program
    .command("compile")
    .description("Compile a task-specific, cited context pack.")
    .argument("<task...>", "the task to compile context for")
    .option("-p, --project <name>", "project scope")
    .option("-b, --budget <tokens>", "approx token budget", (v) => parseInt(v, 10), 4000)
    .option("--raw-limit <n>", "max raw-archive excerpts to append", (v) => parseInt(v, 10), 3)
    .option("--save", "save the pack to .superman/context-packs/")
    .option("--json", "output JSON (markdown + metadata)")
    .action((taskParts: string[], opts) => {
      const { db, paths } = openWorkspaceDb();
      const config = loadConfig(paths);
      const task = taskParts.join(" ");
      const result = compileContext(db, {
        task,
        project: opts.project ?? config.defaultProject,
        tokenBudget: opts.budget,
        rawLimit: opts.rawLimit,
        weights: config.ranking,
        halfLifeDays: config.recencyHalfLifeDays,
      });
      db.close();

      let savedPath: string | undefined;
      if (opts.save) {
        const slug = task.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50) || "pack";
        const stamp = new Date().toISOString().replace(/[:.]/g, "-");
        savedPath = join(paths.contextPacks, `${stamp}__${slug}.md`);
        writeFileSync(savedPath, result.markdown, "utf8");
      }

      if (opts.json) {
        console.log(JSON.stringify({ ...result, savedPath }, null, 2));
      } else {
        console.log(result.markdown);
        if (savedPath) console.error(`\nSaved to ${savedPath}`);
      }
    });

  // ---- distill ------------------------------------------------------------
  program
    .command("distill")
    .description("Extract candidate memories from undistilled raw sources (for review).")
    .option("-p, --project <name>", "limit to a project scope")
    .option("-l, --limit <n>", "max sources to process", (v) => parseInt(v, 10))
    .option("--source <id>", "distill only this source id", (v) => parseInt(v.replace(/^src_/, ""), 10))
    .option("--min-confidence <n>", "drop candidates below this confidence", parseFloat)
    .option("--dry-run", "report candidates without writing")
    .option("--json", "output JSON")
    .action(async (opts) => {
      const { db, paths } = openWorkspaceDb();
      const config = loadConfig(paths);
      const extractor = heuristicExtractor({ minConfidence: opts.minConfidence });
      const stats = await distill(db, extractor, {
        project: opts.project ?? config.defaultProject,
        limit: opts.limit,
        sourceId: opts.source,
        dryRun: Boolean(opts.dryRun),
      });
      const pending = countCandidates(db, opts.project ?? config.defaultProject);
      db.close();

      if (opts.json) {
        console.log(JSON.stringify({ ...stats, pendingReview: pending }, null, 2));
      } else {
        const verb = opts.dryRun ? "Would extract" : "Extracted";
        console.log(`${verb} ${stats.candidatesCreated} candidate(s) from ${stats.sourcesProcessed} source(s) [${stats.extractor}]`);
        const byType = Object.entries(stats.byType).map(([t, n]) => `${t}:${n}`).join(", ");
        if (byType) console.log(`  by type:    ${byType}`);
        if (stats.skippedDuplicate > 0) console.log(`  duplicates: ${stats.skippedDuplicate}`);
        if (!opts.dryRun) console.log(`\n${pending} candidate(s) awaiting review. Run: memory review`);
      }
    });

  // ---- review / approve / reject -----------------------------------------
  program
    .command("review")
    .description("List proposed candidate memories awaiting approval.")
    .option("-p, --project <name>", "limit to a project scope")
    .option("-l, --limit <n>", "max candidates to show", (v) => parseInt(v, 10), 25)
    .option("--json", "output JSON")
    .action((opts) => {
      const { db, paths } = openWorkspaceDb();
      const config = loadConfig(paths);
      const candidates = listCandidates(db, {
        project: opts.project ?? config.defaultProject,
        limit: opts.limit,
      });
      db.close();

      if (opts.json) {
        console.log(JSON.stringify(candidates, null, 2));
        return;
      }
      if (candidates.length === 0) {
        console.log("No candidates awaiting review. Run `memory distill` to extract some.");
        return;
      }
      console.log(`${candidates.length} candidate(s) awaiting review:\n`);
      for (const c of candidates) {
        const src = c.evidence[0]?.source;
        const ref = src ? (src.uri ?? src.title ?? `src_${src.id}`) : "(no source)";
        console.log(`mem_${c.memory.id}  [${c.memory.type}]  confidence ${c.memory.confidence.toFixed(2)}`);
        console.log(`  ${c.memory.text}`);
        console.log(`  why: ${c.memory.rationale ?? "n/a"}  •  source: ${ref}`);
        console.log("");
      }
      console.log("Approve: memory approve <id...|--all>   Reject: memory reject <id...|--all>");
    });

  const parseIds = (ids: string[]) =>
    ids.map((s) => parseInt(s.replace(/^mem_/, ""), 10)).filter((n) => !Number.isNaN(n));

  program
    .command("approve")
    .description("Approve candidate memories (proposed → active).")
    .argument("[ids...]", "memory ids (e.g. 12 mem_13)")
    .option("--all", "approve all pending candidates")
    .option("-p, --project <name>", "(with --all) limit to a project scope")
    .action((ids: string[], opts: { all?: boolean; project?: string }) => {
      const { db, paths } = openWorkspaceDb();
      const config = loadConfig(paths);
      if (opts.all) {
        const n = approveAll(db, opts.project ?? config.defaultProject);
        db.close();
        console.log(`Approved ${n} candidate(s).`);
        return;
      }
      const targets = parseIds(ids);
      if (targets.length === 0) {
        db.close();
        throw new Error("Provide memory id(s) or --all.");
      }
      let ok = 0;
      for (const id of targets) {
        if (approveCandidate(db, id)) ok++;
        else console.error(`  mem_${id}: not a pending candidate, skipped.`);
      }
      db.close();
      console.log(`Approved ${ok}/${targets.length} candidate(s).`);
    });

  program
    .command("reject")
    .description("Reject candidate memories (proposed → archived).")
    .argument("[ids...]", "memory ids (e.g. 12 mem_13)")
    .option("--all", "reject all pending candidates")
    .option("-p, --project <name>", "(with --all) limit to a project scope")
    .action((ids: string[], opts: { all?: boolean; project?: string }) => {
      const { db, paths } = openWorkspaceDb();
      const config = loadConfig(paths);
      if (opts.all) {
        const n = rejectAll(db, opts.project ?? config.defaultProject);
        db.close();
        console.log(`Rejected ${n} candidate(s).`);
        return;
      }
      const targets = parseIds(ids);
      if (targets.length === 0) {
        db.close();
        throw new Error("Provide memory id(s) or --all.");
      }
      let ok = 0;
      for (const id of targets) if (rejectCandidate(db, id)) ok++;
      db.close();
      console.log(`Rejected ${ok}/${targets.length} candidate(s).`);
    });

  return program;
}

export async function run(argv: string[]): Promise<number> {
  const program = buildProgram();
  program.exitOverride(); // throw instead of process.exit so we control errors
  try {
    await program.parseAsync(argv);
    return 0;
  } catch (err) {
    // Commander throws for --help/--version too; those are not errors.
    const code = (err as { code?: string }).code;
    if (code === "commander.helpDisplayed" || code === "commander.version" || code === "commander.help") {
      return 0;
    }
    if (err instanceof NoWorkspaceError) {
      console.error(err.message);
      return 1;
    }
    console.error(`Error: ${(err as Error).message}`);
    return 1;
  }
}
