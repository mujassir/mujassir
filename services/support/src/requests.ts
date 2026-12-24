// Saving requests, filing them in GitHub, and forgetting them after 12 months.

import { APPS, TYPES } from "./apps";
import type { Env } from "./env";
import { createIssue, findIssue, labelIssue } from "./github";
import type { Submission } from "./submission";

/** How long one try at filing may take before another may start. */
const CLAIM_MS = 5 * 60_000;
const KEEP_MONTHS = 12;

export interface Row {
  number: number;
  reference: string;
  app: string;
  type: string;
  name: string;
  email: string | null;
  message: string;
  device: string | null;
  created_at: number;
  attempts: number;
}

export async function savedReference(env: Env, clientId: string): Promise<string | null> {
  return env.DB.prepare("SELECT reference FROM requests WHERE client_id = ?").bind(clientId).first<string>("reference");
}

export async function save(env: Env, s: Submission, now = Date.now()): Promise<{ reference: string; number: number }> {
  const prefix = APPS.get(s.app)!.prefix;
  // One batch is one transaction: a request never lacks its reference.
  const results = await env.DB.batch<{ number: number; reference: string }>([
    env.DB.prepare(
      `INSERT INTO requests (client_id, app, type, name, email, message, device, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (client_id) DO NOTHING`,
    ).bind(s.id, s.app, s.type, s.name, s.email, s.message, s.device, now),
    env.DB.prepare("UPDATE requests SET reference = ? || '-' || number WHERE client_id = ? AND reference = ''").bind(prefix, s.id),
    env.DB.prepare("SELECT number, reference FROM requests WHERE client_id = ?").bind(s.id),
  ]);
  return results[2].results[0];
}

/** Files one request, unless it is filed already or someone else is filing it now. */
export async function file(env: Env, number: number, now = Date.now()): Promise<void> {
  const row = await env.DB.prepare(
    `UPDATE requests SET attempts = attempts + 1, claimed_at = ?1
     WHERE number = ?2 AND issue_number IS NULL AND erased_at IS NULL AND (claimed_at IS NULL OR claimed_at < ?3)
     RETURNING number, reference, app, type, name, email, message, device, created_at, attempts`,
  )
    .bind(now, number, now - CLAIM_MS)
    .first<Row>();
  if (!row) return;
  try {
    // A second try: GitHub may have made the issue the first time without us hearing.
    const earlier = row.attempts > 1 ? await findIssue(env, marker(row), `app: ${row.app}`, row.created_at) : null;
    const issue = earlier ?? (await createIssue(env, env.INBOX_REPO, issueFor(row, env.TEST_REQUESTS === "true")));
    await env.DB.prepare("UPDATE requests SET issue_number = ?, claimed_at = NULL WHERE number = ?").bind(issue, number).run();
  } catch (error) {
    await env.DB.prepare("UPDATE requests SET claimed_at = NULL WHERE number = ?").bind(number).run();
    throw error;
  }
}

/** Oldest tries last, so one that always fails can't hold up the rest. */
export async function fileWaiting(env: Env, now = Date.now()): Promise<void> {
  const { results } = await env.DB.prepare(
    `SELECT number FROM requests WHERE issue_number IS NULL AND erased_at IS NULL AND created_at < ?
     ORDER BY attempts, created_at LIMIT 10`,
  )
    .bind(now - 60_000)
    .all<{ number: number }>();
  for (const { number } of results) {
    try {
      await file(env, number, now);
    } catch (error) {
      logError("could not file a request", error);
    }
  }
}

/** After 12 months: removes what the person wrote, then marks the issue for deletion, then drops the row. */
export async function forgetOld(env: Env, now = Date.now()): Promise<void> {
  const limit = new Date(now);
  limit.setUTCMonth(limit.getUTCMonth() - KEEP_MONTHS);
  await env.DB.prepare(
    `UPDATE requests SET name = '', email = NULL, message = '', device = NULL, erased_at = ?
     WHERE created_at < ? AND erased_at IS NULL`,
  )
    .bind(now, limit.getTime())
    .run();
  await env.DB.prepare("DELETE FROM requests WHERE erased_at IS NOT NULL AND issue_number IS NULL").run();
  const { results } = await env.DB.prepare("SELECT number, issue_number FROM requests WHERE erased_at IS NOT NULL LIMIT 20").all<{
    number: number;
    issue_number: number;
  }>();
  for (const { number, issue_number } of results) {
    try {
      await labelIssue(env, issue_number, "delete-due");
      await env.DB.prepare("DELETE FROM requests WHERE number = ?").bind(number).run();
    } catch (error) {
      logError("could not mark an old issue", error);
    }
  }
}

/** Everything under this heading is what "publish" copies. */
export const MESSAGE_HEADING = "### Message";
const HOW_TO_PUBLISH =
  "_To raise this in the app's public repository, add the `publish` label. Only the title and the message below are copied, so first edit out anything personal._";

const HOW_TO_ADD = [
  "1. In Play Console, add this email to the closed test's tester list.",
  "2. Email the person that they have been added, with the link to the app's testing page.",
  "3. Close this issue.",
].join("\n");

const marker = (row: Row) => `**Reference:** \`${row.reference}\`\n`;

export function issueFor(row: Row, test: boolean): { title: string; body: string; labels: string[] } {
  const labels = [`app: ${row.app}`, `type: ${row.type}`, ...(test ? ["test"] : [])];
  if (row.type === "tester") {
    const phone = row.device ? `**Phone:** ${code(row.device)}\n` : "";
    return {
      title: `[${APPS.get(row.app)?.name ?? row.app}] Tester: ${row.name}`,
      body: `${marker(row)}**Name:** ${code(row.name)}\n${phone}**Google account email:**\n\n${block(row.email ?? "")}\n\n${HOW_TO_ADD}\n`,
      labels,
    };
  }
  const type = TYPES.get(row.type) ?? row.type;
  const first = row.message.split("\n")[0].trim();
  const short = first.length > 80 ? `${first.slice(0, 79).trimEnd()}…` : first;
  const lines = [
    marker(row).trimEnd(),
    `**Name:** ${code(row.name)}`,
    `**Email:** ${row.email ? code(row.email) : "not given, so no reply is possible"}`,
    ...(row.device ? [`**Device:** ${code(row.device)}`] : []),
    ...repoLinks(row.app),
  ];
  return {
    title: `[${APPS.get(row.app)?.name ?? row.app}] ${type}: ${short}`,
    body: `${lines[0]}\n${lines.slice(1).join("\n")}\n\n${HOW_TO_PUBLISH}\n\n${MESSAGE_HEADING}\n\n${block(row.message)}\n`,
    labels,
  };
}

function repoLinks(key: string): string[] {
  const app = APPS.get(key);
  if (!app) return [];
  const url = `https://github.com/${app.repo}`;
  return [`**App repo:** [${app.repo}](${url}) · [Issues](${url}/issues) · [New issue](${url}/issues/new)`];
}

// What people write is shown as code: no @mentions, links, pictures or HTML.
const code = (text: string) => `\`${text.replaceAll("`", "'")}\``;

function block(text: string): string {
  const longest = Math.max(2, ...(text.match(/`+/g) ?? []).map((run) => run.length));
  const fence = "`".repeat(longest + 1);
  return `${fence}text\n${text}\n${fence}`;
}

/** Only our own words and status codes: never what a person wrote. */
export function logError(what: string, error: unknown): void {
  console.error(what, error instanceof Error ? error.message : "unknown");
}
