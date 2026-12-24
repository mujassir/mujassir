// The "publish" label in the inbox: raises a public issue in the app's own repository, with only the
// title and the message, and comments with its link.

import { APPS } from "./apps";
import type { Env } from "./env";
import { comment, createIssue, GitHubError, labelIssue, unlabelIssue } from "./github";
import { logError, MESSAGE_HEADING } from "./requests";

const CLAIM_MS = 5 * 60_000;
/** The labels every app repository already has. */
const PUBLIC_LABEL: Record<string, string> = { question: "question", issue: "bug", idea: "enhancement" };
const ANY_EMAIL = /[^\s@<>()`"']+@[^\s@<>()`"']+\.[a-z]{2,}/i;

export interface InboxIssue {
  number: number;
  title: string;
  body: string | null;
  labels: { name: string }[];
}

export interface LabelEvent {
  action: string;
  label?: { name: string };
  repository: { full_name: string };
  issue: InboxIssue;
}

export async function isFromGitHub(env: Env, text: string, signature: string | null): Promise<boolean> {
  const hex = /^sha256=([0-9a-f]{64})$/.exec(signature ?? "")?.[1];
  if (!env.GITHUB_WEBHOOK_SECRET || !hex) return false;
  const encode = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", encode.encode(env.GITHUB_WEBHOOK_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  const bytes = Uint8Array.from(hex.match(/../g)!, (pair) => parseInt(pair, 16));
  // verify() compares in constant time.
  return crypto.subtle.verify("HMAC", key, bytes, encode.encode(text));
}

export async function publish(env: Env, inbox: InboxIssue, now = Date.now()): Promise<void> {
  const refused = (why: string) => giveBack(env, inbox.number, why);
  const label = (kind: string) => inbox.labels.find(({ name }) => name.startsWith(`${kind}: `))?.name.slice(kind.length + 2) ?? "";
  if (inbox.labels.some(({ name }) => name === "test")) return refused("This is a test request, so it was not published.");
  if (label("type") === "tester") return refused("Not published: this is a tester's request, with their email address.");
  const app = APPS.get(label("app"));
  if (!app) return refused("Not published: this issue needs one `app:` label.");

  const at = inbox.body?.indexOf(`${MESSAGE_HEADING}\n`) ?? -1;
  const message = at < 0 ? "" : inbox.body!.slice(at + MESSAGE_HEADING.length).replace(/\r\n/g, "\n").trim();
  if (!message) return refused(`Not published: there is no text under the "Message" heading.`);
  const title = inbox.title.replace(/^\[[^\]]*\]\s*(Question|Issue|Idea):\s*/, "").trim() || inbox.title;
  if (ANY_EMAIL.test(title) || ANY_EMAIL.test(message)) {
    return refused("Not published: the title or message has an email address in it. Edit it out, then add the `publish` label again.");
  }

  const claim = await env.DB.prepare(
    `INSERT INTO published (inbox_issue, repo, claimed_at) VALUES (?1, ?2, ?3)
     ON CONFLICT (inbox_issue) DO UPDATE SET repo = ?2, claimed_at = ?3 WHERE issue_number IS NULL AND claimed_at < ?4
     RETURNING inbox_issue`,
  )
    .bind(inbox.number, app.repo, now, now - CLAIM_MS)
    .first();
  if (!claim) {
    const earlier = await env.DB.prepare("SELECT repo, issue_number FROM published WHERE inbox_issue = ?")
      .bind(inbox.number)
      .first<{ repo: string; issue_number: number | null }>();
    // Otherwise it is being published right now.
    if (earlier?.issue_number) await done(env, inbox.number, earlier.repo, earlier.issue_number);
    return;
  }

  let number: number;
  try {
    const kind = PUBLIC_LABEL[label("type")];
    number = await createIssue(env, app.repo, {
      title,
      body: `${message}\n`,
      labels: kind ? [kind] : [],
    });
  } catch (error) {
    logError("could not raise a public issue", error);
    await env.DB.prepare("DELETE FROM published WHERE inbox_issue = ?").bind(inbox.number).run();
    if (error instanceof GitHubError && [403, 404, 422].includes(error.status)) {
      return refused(`Not published: GitHub refused (${error.status}). Check that the GitHub App is installed on \`${app.repo}\`, then add the \`publish\` label again.`);
    }
    return refused(`GitHub did not confirm the public issue. Look in https://github.com/${app.repo}/issues first; if it isn't there, add the \`publish\` label again.`);
  }
  await env.DB.prepare("UPDATE published SET issue_number = ? WHERE inbox_issue = ?").bind(number, inbox.number).run();
  await done(env, inbox.number, app.repo, number);
}

async function done(env: Env, inboxIssue: number, repo: string, number: number): Promise<void> {
  await comment(env, inboxIssue, `Published: https://github.com/${repo}/issues/${number}`);
  await labelIssue(env, inboxIssue, "published");
  await unlabelIssue(env, inboxIssue, "publish");
}

/** Says why, and takes the label off so that it can be added again. */
async function giveBack(env: Env, inboxIssue: number, why: string): Promise<void> {
  await comment(env, inboxIssue, why);
  await unlabelIssue(env, inboxIssue, "publish");
}
