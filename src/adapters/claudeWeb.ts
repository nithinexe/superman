// claude.ai web adapter (EXPERIMENTAL) — for chats that live only in the
// claude.ai web app and never touch disk. For Claude *Code* sessions, use the
// claude-code adapter instead: it reads local transcripts and needs none of
// this.
//
// ─────────────────────────────────────────────────────────────────────────
//  READ THIS BEFORE USING
// ─────────────────────────────────────────────────────────────────────────
//  • It drives a real, *user-authenticated* browser (your own login) and
//    replays claude.ai's internal JSON API. It does NOT bypass auth, solve
//    captchas, or use credentials you didn't enter yourself.
//  • Automated access to claude.ai may be restricted by Anthropic's Terms of
//    Service. You are responsible for using this only on your own account and
//    within those terms. It is OFF by default and gated behind --experimental.
//  • The internal endpoints are undocumented and can change without notice;
//    the request shapes below are best-effort and isolated in clearly marked
//    functions so they're easy to fix. This path is UNTESTED against live
//    claude.ai in this codebase — verify before relying on it.
//  • Playwright is an optional peer dependency, imported dynamically. If it's
//    not installed you'll get a clear instruction instead of a crash.
//
//  Auth model — assisted login, persisted session:
//    1. `claudeWebLogin()` opens a headed browser; you log in by hand
//       (magic link / Google / etc.). We save the storage state to
//       .superman/auth/claude-web.json.
//    2. The adapter reuses that storage state to call the API. No password is
//       ever read or stored by Superman.

import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type { RawRecord, SourceAdapter } from "../core/ingest.js";

// Dynamic, type-erased import so the project builds without Playwright present.
async function loadPlaywright(): Promise<any> {
  const moduleName = "playwright";
  try {
    return await import(moduleName);
  } catch {
    throw new Error(
      "Playwright is not installed. The claude-web adapter is optional and " +
        "experimental.\n  Install it with:  npm i -D playwright && npx playwright install chromium",
    );
  }
}

const CLAUDE_ORIGIN = "https://claude.ai";

export interface ClaudeWebOptions {
  /** Path to the persisted storage state (cookies). */
  authFile: string;
  /** Cap on conversations to pull (newest first). */
  limit?: number;
  project?: string | null;
  /** Run the browser visibly (used by login). */
  headed?: boolean;
}

/**
 * Open a visible browser so the user can log in, then persist the session.
 * Returns when an authenticated app session is detected (or times out).
 */
export async function claudeWebLogin(authFile: string, timeoutMs = 180_000): Promise<void> {
  const pw = await loadPlaywright();
  mkdirSync(dirname(authFile), { recursive: true });
  const browser = await pw.chromium.launch({ headless: false });
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(`${CLAUDE_ORIGIN}/login`);

  // Wait until the user has reached the authenticated app (cookie present).
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const cookies = await context.cookies(CLAUDE_ORIGIN);
    if (cookies.some((c: any) => c.name === "sessionKey" && c.value)) break;
    await page.waitForTimeout(1000);
  }
  await context.storageState({ path: authFile });
  await browser.close();
}

// ── Internal-API shapes (UNVERIFIED — adjust against live claude.ai) ────────
//
// These mirror the calls the web app makes. Kept tiny and isolated so that if
// the API drifts, only this block needs updating.

async function fetchOrganizationId(api: any): Promise<string> {
  const res = await api.get(`${CLAUDE_ORIGIN}/api/organizations`);
  if (!res.ok()) throw new Error(`organizations request failed: ${res.status()}`);
  const orgs = await res.json();
  const org = Array.isArray(orgs) ? orgs[0] : orgs;
  const id = org?.uuid ?? org?.id;
  if (!id) throw new Error("could not determine organization id from API response");
  return id;
}

async function fetchConversationList(api: any, orgId: string): Promise<any[]> {
  const res = await api.get(
    `${CLAUDE_ORIGIN}/api/organizations/${orgId}/chat_conversations`,
  );
  if (!res.ok()) throw new Error(`conversation list failed: ${res.status()}`);
  return res.json();
}

async function fetchConversation(api: any, orgId: string, convoId: string): Promise<any> {
  const res = await api.get(
    `${CLAUDE_ORIGIN}/api/organizations/${orgId}/chat_conversations/${convoId}`,
  );
  if (!res.ok()) throw new Error(`conversation ${convoId} failed: ${res.status()}`);
  return res.json();
}

function* conversationToRecords(convo: any, project: string | null): Generator<RawRecord> {
  const convoId = convo?.uuid ?? convo?.id ?? "unknown";
  const title = convo?.name ?? convo?.title ?? `conversation ${convoId}`;
  const messages: any[] = convo?.chat_messages ?? convo?.messages ?? [];
  for (const m of messages) {
    const role = m?.sender ?? m?.role ?? "unknown";
    // Message text may be a string or an array of content blocks.
    let text = "";
    if (typeof m?.text === "string") text = m.text;
    else if (Array.isArray(m?.content)) {
      text = m.content.map((b: any) => b?.text ?? "").filter(Boolean).join("\n");
    }
    if (!text.trim()) continue;
    yield {
      source_type: "chat",
      uri: `claude-web:${convoId}:${m?.uuid ?? m?.id ?? ""}`,
      title: `${role} — ${title}`,
      content: `${role}: ${text}`,
      timestamp: m?.created_at ?? m?.timestamp,
      project,
      meta: { role, conversationId: convoId, conversationTitle: title },
    };
  }
}

export function claudeWebAdapter(opts: ClaudeWebOptions): SourceAdapter {
  return {
    name: "claude-web",
    describe: () => `claude.ai web (experimental) using ${opts.authFile}`,
    async *records(): AsyncGenerator<RawRecord> {
      if (!existsSync(opts.authFile)) {
        throw new Error(
          `Not logged in. Run \`memory claude-login\` first to authenticate and ` +
            `save a session to ${opts.authFile}.`,
        );
      }
      const pw = await loadPlaywright();
      const browser = await pw.chromium.launch({ headless: !opts.headed });
      const context = await browser.newContext({ storageState: opts.authFile });
      // page.request shares the context's cookies, so API calls are authenticated.
      const api = context.request;
      try {
        const orgId = await fetchOrganizationId(api);
        const list = await fetchConversationList(api, orgId);
        const limited = opts.limit ? list.slice(0, opts.limit) : list;
        for (const summary of limited) {
          const convoId = summary?.uuid ?? summary?.id;
          if (!convoId) continue;
          const full = await fetchConversation(api, orgId, convoId);
          yield* conversationToRecords(full, opts.project ?? null);
        }
      } finally {
        await browser.close();
      }
    },
  };
}
