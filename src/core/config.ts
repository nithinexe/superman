// Workspace location + configuration.
//
// A Superman workspace is a `.superman/` directory. We discover it by walking
// up from the current directory (like git), so commands work from subfolders.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

export const WORKSPACE_DIR = ".superman";

export interface RankingWeights {
  relevance: number;
  recency: number;
  confidence: number;
  scope: number;
  pinned: number;
  stalePenalty: number;
  disputedPenalty: number;
}

export interface WorkspaceConfig {
  workspace: string;
  defaultProject: string | null;
  recencyHalfLifeDays: number;
  ranking: RankingWeights;
}

export const DEFAULT_CONFIG: WorkspaceConfig = {
  workspace: "superman",
  defaultProject: null,
  recencyHalfLifeDays: 30,
  ranking: {
    relevance: 0.4,
    recency: 0.2,
    confidence: 0.15,
    scope: 0.15,
    pinned: 0.1,
    stalePenalty: 0.3,
    disputedPenalty: 0.5,
  },
};

export interface WorkspacePaths {
  root: string; // the .superman directory
  db: string;
  raw: string;
  exports: string;
  contextPacks: string;
  config: string;
}

export function workspacePaths(root: string): WorkspacePaths {
  return {
    root,
    db: join(root, "superman.db"),
    raw: join(root, "raw"),
    exports: join(root, "exports"),
    contextPacks: join(root, "context-packs"),
    config: join(root, "config.json"),
  };
}

/** Walk up from `start` looking for an existing `.superman/` directory. */
export function findWorkspace(start: string = process.cwd()): string | null {
  let dir = resolve(start);
  // eslint-disable-next-line no-constant-condition
  while (true) {
    const candidate = join(dir, WORKSPACE_DIR);
    if (existsSync(candidate)) return candidate;
    const parent = dirname(dir);
    if (parent === dir) return null; // reached filesystem root
    dir = parent;
  }
}

export class NoWorkspaceError extends Error {
  constructor() {
    super(
      `No Superman workspace found. Run \`memory init\` to create one in the current directory.`,
    );
    this.name = "NoWorkspaceError";
  }
}

/** Find the workspace or throw a clear, actionable error. */
export function requireWorkspace(start?: string): WorkspacePaths {
  const root = findWorkspace(start);
  if (!root) throw new NoWorkspaceError();
  return workspacePaths(root);
}

/** Create `.superman/` and its subfolders + config. Idempotent. */
export function initWorkspace(
  dir: string = process.cwd(),
  overrides: Partial<WorkspaceConfig> = {},
): { paths: WorkspacePaths; created: boolean } {
  const root = join(resolve(dir), WORKSPACE_DIR);
  const created = !existsSync(root);
  const paths = workspacePaths(root);

  for (const p of [paths.root, paths.raw, paths.exports, paths.contextPacks]) {
    mkdirSync(p, { recursive: true });
  }

  if (!existsSync(paths.config)) {
    const config: WorkspaceConfig = { ...DEFAULT_CONFIG, ...overrides };
    writeFileSync(paths.config, JSON.stringify(config, null, 2) + "\n", "utf8");
  }

  return { paths, created };
}

export function loadConfig(paths: WorkspacePaths): WorkspaceConfig {
  if (!existsSync(paths.config)) return DEFAULT_CONFIG;
  try {
    const raw = JSON.parse(readFileSync(paths.config, "utf8"));
    return {
      ...DEFAULT_CONFIG,
      ...raw,
      ranking: { ...DEFAULT_CONFIG.ranking, ...(raw.ranking ?? {}) },
    };
  } catch {
    return DEFAULT_CONFIG;
  }
}
