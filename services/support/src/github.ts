// A GitHub App's access to issues, one repository at a time.

import type { Env } from "./env";

const API = "https://api.github.com";

export class GitHubError extends Error {
  constructor(what: string, readonly status: number) {
    super(`GitHub: ${what} answered ${status}`);
  }
}

const saved = new Map<string, { token: string; until: number }>();

export function forgetToken(): void {
  saved.clear();
}

async function call(path: string, bearer: string, method = "GET", body?: unknown): Promise<Response> {
  return fetch(API + path, {
    method,
    headers: {
      Authorization: `Bearer ${bearer}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "app-support",
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
}

async function installationToken(env: Env, repository: string): Promise<string> {
  if (!env.GITHUB_APP_ID || !env.GITHUB_APP_KEY) throw new Error("GITHUB_APP_ID or GITHUB_APP_KEY is not set");
  const known = saved.get(repository);
  if (known && known.until > Date.now()) return known.token;

  const jwt = await appToken(env.GITHUB_APP_ID, env.GITHUB_APP_KEY);
  const found = await call(`/repos/${repository}/installation`, jwt);
  if (!found.ok) throw new GitHubError("finding the installation", found.status);
  const { id } = (await found.json()) as { id: number };
  // Only this repository's issues, whatever else the App may reach.
  const made = await call(`/app/installations/${id}/access_tokens`, jwt, "POST", {
    repositories: [repository.split("/")[1]],
    permissions: { issues: "write" },
  });
  if (!made.ok) throw new GitHubError("making a token", made.status);
  const { token } = (await made.json()) as { token: string };
  // Tokens last an hour.
  saved.set(repository, { token, until: Date.now() + 50 * 60_000 });
  return token;
}

async function repo(env: Env, repository: string, path: string, method = "GET", body?: unknown): Promise<Response> {
  const response = await call(`/repos/${repository}${path}`, await installationToken(env, repository), method, body);
  if (response.status === 401) saved.delete(repository);
  return response;
}

export async function createIssue(env: Env, repository: string, issue: { title: string; body: string; labels: string[] }): Promise<number> {
  const response = await repo(env, repository, "/issues", "POST", issue);
  if (response.status !== 201) throw new GitHubError("creating an issue", response.status);
  return ((await response.json()) as { number: number }).number;
}

/** An issue made earlier whose body starts with `marker`, for when an answer from GitHub got lost. */
export async function findIssue(env: Env, marker: string, label: string, since: number): Promise<number | null> {
  for (let page = 1; page <= 10; page++) {
    const query = new URLSearchParams({
      state: "all",
      labels: label,
      since: new Date(since - 60_000).toISOString().replace(/\.\d+Z$/, "Z"),
      per_page: "100",
      page: String(page),
    });
    const response = await repo(env, env.INBOX_REPO, `/issues?${query}`);
    if (!response.ok) throw new GitHubError("listing issues", response.status);
    const issues = (await response.json()) as { number: number; body: string | null }[];
    const match = issues.find((issue) => issue.body?.startsWith(marker));
    if (match) return match.number;
    if (issues.length < 100) return null;
  }
  // Too many to be sure: better to try again later than to file it twice.
  throw new Error("GitHub: too many issues to search");
}

/** Labels an inbox issue. Fine if the issue no longer exists. */
export async function labelIssue(env: Env, number: number, label: string): Promise<void> {
  const response = await repo(env, env.INBOX_REPO, `/issues/${number}/labels`, "POST", { labels: [label] });
  if (!response.ok && response.status !== 404 && response.status !== 410) throw new GitHubError("adding a label", response.status);
}

export async function unlabelIssue(env: Env, number: number, label: string): Promise<void> {
  const response = await repo(env, env.INBOX_REPO, `/issues/${number}/labels/${encodeURIComponent(label)}`, "DELETE");
  if (!response.ok && response.status !== 404) throw new GitHubError("removing a label", response.status);
}

export async function comment(env: Env, number: number, body: string): Promise<void> {
  const response = await repo(env, env.INBOX_REPO, `/issues/${number}/comments`, "POST", { body });
  if (!response.ok) throw new GitHubError("adding a comment", response.status);
}

async function appToken(appId: string, pem: string): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const head = base64Url(new TextEncoder().encode(JSON.stringify({ alg: "RS256", typ: "JWT" })));
  const claims = base64Url(new TextEncoder().encode(JSON.stringify({ iat: now - 60, exp: now + 540, iss: appId.trim() })));
  const key = await crypto.subtle.importKey("pkcs8", pkcs8(pem), { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(`${head}.${claims}`));
  return `${head}.${claims}.${base64Url(new Uint8Array(signature))}`;
}

function base64Url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

/** GitHub's .pem is PKCS#1 ("RSA PRIVATE KEY"); Web Crypto wants PKCS#8, which is the same key in a wrapper. */
function pkcs8(pem: string): Uint8Array {
  const der = Uint8Array.from(atob(pem.replace(/-----[^-]+-----|\\n|\s/g, "")), (c) => c.charCodeAt(0));
  if (!pem.includes("RSA PRIVATE KEY")) return der;
  const version = [0x02, 0x01, 0x00];
  const rsa = [0x30, 0x0d, 0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01, 0x05, 0x00];
  return tlv(0x30, new Uint8Array([...version, ...rsa, ...tlv(0x04, der)]));
}

function tlv(tag: number, value: Uint8Array): Uint8Array {
  const n = value.length;
  const length = n < 128 ? [n] : n < 256 ? [0x81, n] : [0x82, n >> 8, n & 255];
  return new Uint8Array([tag, ...length, ...value]);
}
