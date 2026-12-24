import { applyD1Migrations, createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { env as rawEnv } from "cloudflare:workers";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Env } from "../src/env";
import { forgetToken } from "../src/github";
import worker from "../src/index";
import { fileWaiting, forgetOld, issueFor } from "../src/requests";

const base = rawEnv as unknown as Env & { TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1] };
const ORIGIN = "https://mujassir.com";
let env: Env;
let publicKey: CryptoKey;
let pem: string;

/** A stand-in for GitHub and Turnstile. */
class Outside {
  issues = new Map<string, any[]>();
  comments: { issue: number; body: string }[] = [];
  tokensFor: any[] = [];
  turnstile: any = { success: true, hostname: "mujassir.com", action: "support" };
  turnstileCalls = 0;
  /** "down": refuses. "lost": makes the issue, but the answer never arrives. */
  creating: "ok" | "down" | "lost" | "forbidden" = "ok";
  labelsAdded: string[] = [];
  labelsRemoved: string[] = [];

  in(repo: string): any[] {
    if (!this.issues.has(repo)) this.issues.set(repo, []);
    return this.issues.get(repo)!;
  }

  fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = new URL(String(input));
    const method = init?.method ?? "GET";
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    if (url.hostname === "challenges.cloudflare.com") {
      this.turnstileCalls++;
      return Response.json(this.turnstile);
    }
    if (url.hostname !== "api.github.com") throw new Error(`unexpected request to ${url}`);
    const bearer = new Headers(init?.headers).get("Authorization")!.slice(7);
    if (url.pathname.endsWith("/installation")) {
      expect(await signedByApp(bearer)).toBe(true);
      return Response.json({ id: 7 });
    }
    if (url.pathname === "/app/installations/7/access_tokens") {
      this.tokensFor.push(body);
      return Response.json({ token: `token-${body.repositories[0]}` }, { status: 201 });
    }
    const [, owner, name, ...rest] = url.pathname.slice(1).split("/");
    const repo = `${owner}/${name}`;
    expect(bearer).toBe(`token-${name}`);
    const path = rest.join("/");
    if (path === "issues" && method === "POST") {
      if (this.creating === "down") return new Response("", { status: 502 });
      if (this.creating === "forbidden") return new Response("", { status: 403 });
      const number = this.in(repo).length + 1;
      this.in(repo).push({ number, ...body });
      if (this.creating === "lost") throw new Error("connection lost");
      return Response.json({ number }, { status: 201 });
    }
    if (path === "issues") return Response.json(this.in(repo));
    if (path.endsWith("/comments")) this.comments.push({ issue: Number(rest[1]), body: body.body });
    else if (method === "DELETE") this.labelsRemoved.push(decodeURIComponent(rest[3]));
    else if (path.endsWith("/labels")) this.labelsAdded.push(...body.labels);
    else throw new Error(`unexpected ${method} ${url}`);
    return Response.json([]);
  };
}

let outside: Outside;
const INBOX = "mujassir/support-inbox";

async function signedByApp(jwt: string): Promise<boolean> {
  const [head, claims, signature] = jwt.split(".");
  const bytes = (text: string) => Uint8Array.from(atob(text.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0));
  expect(JSON.parse(new TextDecoder().decode(bytes(claims))).iss).toBe("1234");
  return crypto.subtle.verify("RSASSA-PKCS1-v1_5", publicKey, bytes(signature), new TextEncoder().encode(`${head}.${claims}`));
}

beforeAll(async () => {
  await applyD1Migrations(base.DB, base.TEST_MIGRATIONS);
  const pair = (await crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true,
    ["sign", "verify"],
  )) as CryptoKeyPair;
  publicKey = pair.publicKey;
  // As GitHub gives it: PKCS#1, which is what PKCS#8 wraps after 26 bytes.
  const der = new Uint8Array((await crypto.subtle.exportKey("pkcs8", pair.privateKey)) as ArrayBuffer).slice(26);
  const lines = btoa(String.fromCharCode(...der)).match(/.{1,64}/g)!.join("\n");
  pem = `-----BEGIN RSA PRIVATE KEY-----\n${lines}\n-----END RSA PRIVATE KEY-----\n`;
});

beforeEach(async () => {
  await base.DB.batch([base.DB.prepare("DELETE FROM requests"), base.DB.prepare("DELETE FROM published")]);
  outside = new Outside();
  vi.stubGlobal("fetch", outside.fetch);
  vi.spyOn(console, "error").mockImplementation(() => {});
  forgetToken();
  env = {
    ...base,
    DB: base.DB,
    SEND_LIMIT: { limit: async () => ({ success: true }) },
    ALLOWED_ORIGINS: ORIGIN,
    TURNSTILE_HOSTNAMES: "mujassir.com",
    INBOX_REPO: INBOX,
    TEST_REQUESTS: "false",
    TURNSTILE_SECRET: "secret",
    GITHUB_APP_ID: "1234",
    GITHUB_APP_KEY: pem,
    GITHUB_WEBHOOK_SECRET: "hook",
  };
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const form = (fields: Record<string, unknown> = {}) => ({
  id: crypto.randomUUID(),
  app: "runcheck",
  type: "issue",
  name: "Sam",
  email: "sam@example.com",
  message: "My sleep tab is empty.\nIt was fine yesterday.",
  device: "iPhone 16, iOS 26",
  turnstileToken: "token",
  ...fields,
});

async function fetchWorker(path: string, init: RequestInit): Promise<Response> {
  const ctx = createExecutionContext();
  const response = await worker.fetch(new Request(`https://support.test${path}`, init), env, ctx);
  await waitOnExecutionContext(ctx);
  return response;
}

async function send(body: unknown, headers: Record<string, string> = {}): Promise<{ status: number; body: any; headers: Headers }> {
  const response = await fetchWorker("/v1/requests", {
    method: "POST",
    headers: { Origin: ORIGIN, "Content-Type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
  return { status: response.status, body: await response.json(), headers: response.headers };
}

const rows = async () => (await env.DB.prepare("SELECT * FROM requests ORDER BY number").all<any>()).results;

describe("asking to join a test", () => {
  const ask = (fields = {}) => form({ app: "daura-ilmiyah", type: "tester", message: undefined, device: "Pixel 8", ...fields });

  it("files it with the email and what to do", async () => {
    const answer = await send(ask());
    expect(answer.status).toBe(201);
    const [issue] = outside.in(INBOX);
    expect(issue.title).toBe("[Daura] Tester: Sam");
    expect(issue.labels).toEqual(["app: daura-ilmiyah", "type: tester"]);
    expect(issue.body.startsWith(`**Reference:** \`${answer.body.reference}\`\n`)).toBe(true);
    for (const part of ["```text\nsam@example.com\n```", "Pixel 8", "Play Console"]) expect(issue.body).toContain(part);
    expect(issue.body).not.toContain("publish");
  });

  it("needs an email address", async () => {
    for (const email of [undefined, "", "sam"]) {
      const answer = await send(ask({ email }));
      expect(answer).toMatchObject({ status: 400, body: { field: "email" } });
    }
    expect(await rows()).toEqual([]);
  });

  it("is only for apps with a test", async () => {
    expect(await send(ask({ app: "runcheck" }))).toMatchObject({ status: 400, body: { field: "type" } });
    expect(await rows()).toEqual([]);
  });

  it("ignores a message sent along", async () => {
    await send(ask({ message: "Buy cheap things" }));
    expect(outside.in(INBOX)[0].body).not.toContain("cheap");
  });
});

describe("sending a request", () => {
  it.each([
    ["runcheck", "RUN", "ios-fitness-app"],
    ["staylow", "STAY", "game-stay-low"],
    ["offload", "OFF", "ios-storage-manager"],
    ["cassette", "CAS", "ios-music-player"],
    ["daura-ilmiyah", "DAU", "daura-ilmiyah"],
    ["cutnweld", "CUT", "video-editor"],
  ])("saves and files one for %s", async (app, prefix, repo) => {
    const answer = await send(form({ app }));
    expect(answer.status).toBe(201);
    expect(answer.body.reference).toMatch(new RegExp(`^${prefix}-\\d{4,}$`));
    expect(answer.headers.get("Access-Control-Allow-Origin")).toBe(ORIGIN);
    const [row] = await rows();
    expect(row).toMatchObject({ app, reference: answer.body.reference, email: "sam@example.com", issue_number: 1 });
    const [issue] = outside.in(INBOX);
    expect(issue.labels).toEqual([`app: ${app}`, "type: issue"]);
    expect(issue.title).toMatch(/Issue: My sleep tab is empty\.$/);
    expect(issue.body).toContain("sam@example.com");
    expect(issue.body).toContain(`[New issue](https://github.com/mujassir/${repo}/issues/new)`);
    expect(outside.tokensFor).toEqual([{ repositories: ["support-inbox"], permissions: { issues: "write" } }]);
  });

  it("starts references at 1001 or later", async () => {
    expect(Number((await send(form())).body.reference.split("-")[1])).toBeGreaterThan(1000);
  });

  it("needs a name and a message, but not an email", async () => {
    expect(await send(form({ name: "  " }))).toMatchObject({ status: 400, body: { field: "name" } });
    expect(await send(form({ message: "too short" }))).toMatchObject({ status: 400, body: { field: "message" } });
    expect((await send(form({ email: "" }))).status).toBe(201);
    expect(outside.in(INBOX)[0].body).toContain("no reply is possible");
  });

  it("refuses what it can't use", async () => {
    expect((await send(form({ app: "other" }))).status).toBe(400);
    expect((await send(form({ app: "constructor" }))).status).toBe(400);
    expect((await send(form({ type: "spam" }))).status).toBe(400);
    expect((await send(form({ id: "1" }))).status).toBe(400);
    expect(await send(form({ email: "not an email" }))).toMatchObject({ status: 400, body: { field: "email" } });
    expect(await send(form({ message: "x".repeat(4001) }))).toMatchObject({ status: 400, body: { field: "message" } });
    expect((await send("x".repeat(40_000))).status).toBe(413);
    expect((await send("not json")).status).toBe(400);
    expect((await send(form({ turnstileToken: undefined }))).status).toBe(403);
    expect(await rows()).toHaveLength(0);
    expect(outside.turnstileCalls).toBe(0);
  });

  it("refuses other sites, and answers the browser's preflight", async () => {
    expect((await send(form(), { Origin: "https://evil.example" })).status).toBe(403);
    const preflight = await fetchWorker("/v1/requests", { method: "OPTIONS", headers: { Origin: ORIGIN } });
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get("Access-Control-Allow-Headers")).toBe("Content-Type");
  });

  it("answers on the site's own address too", async () => {
    const init = { method: "POST", headers: { Origin: ORIGIN }, body: JSON.stringify(form()) };
    expect((await fetchWorker("/api/support/requests", init)).status).toBe(201);
    expect((await fetchWorker("/api/support/health", {})).status).toBe(200);
    expect((await fetchWorker("/api/support/other", {})).status).toBe(404);
    expect((await fetchWorker("/api/support/requests", { headers: { Origin: ORIGIN } })).status).toBe(405);
  });

  it("offers no way to read requests", async () => {
    expect((await fetchWorker("/v1/requests", { method: "GET", headers: { Origin: ORIGIN } })).status).toBe(405);
    expect((await fetchWorker("/v1/requests/1001", { method: "GET", headers: { Origin: ORIGIN } })).status).toBe(404);
  });

  it("limits how often one address may send", async () => {
    env.SEND_LIMIT = { limit: async () => ({ success: false }) };
    expect((await send(form())).status).toBe(429);
  });

  it("saves only once when the same form is sent twice", async () => {
    const same = form();
    const first = await send(same);
    outside.turnstile = { success: false, "error-codes": ["timeout-or-duplicate"] };
    expect(await send(same)).toMatchObject({ status: 200, body: first.body });
    expect(await rows()).toHaveLength(1);
    expect(outside.in(INBOX)).toHaveLength(1);
  });
});

describe("Turnstile", () => {
  it.each([
    ["a failed check", { success: false, "error-codes": ["invalid-input-response"] }, 403],
    ["another site's token", { success: true, hostname: "evil.example", action: "support" }, 403],
    ["another form's token", { success: true, hostname: "mujassir.com", action: "login" }, 403],
    ["a wrong secret", { success: false, "error-codes": ["invalid-input-secret"] }, 503],
  ])("refuses %s", async (_what, result, status) => {
    outside.turnstile = result;
    expect((await send(form())).status).toBe(status);
    expect(await rows()).toHaveLength(0);
  });

  it("refuses everything while its secret is missing", async () => {
    env.TURNSTILE_SECRET = undefined;
    expect((await send(form())).status).toBe(503);
  });
});

describe("when GitHub has trouble", () => {
  const later = () => Date.now() + 10 * 60_000;

  it("keeps the request and files it later, once", async () => {
    outside.creating = "down";
    expect((await send(form())).status).toBe(201);
    expect(outside.in(INBOX)).toHaveLength(0);
    outside.creating = "ok";
    await fileWaiting(env, later());
    await fileWaiting(env, later());
    expect(outside.in(INBOX)).toHaveLength(1);
    expect((await rows())[0].issue_number).toBe(1);
  });

  it("finds the issue GitHub made without answering", async () => {
    outside.creating = "lost";
    await send(form());
    outside.creating = "ok";
    await fileWaiting(env, later());
    expect(outside.in(INBOX)).toHaveLength(1);
    expect((await rows())[0].issue_number).toBe(1);
  });
});

describe("the inbox issue", () => {
  it("shows what people write as plain text", () => {
    const row = { number: 1, reference: "RUN-1", app: "runcheck", type: "idea", name: "`@bob`", email: null, device: null, created_at: 0, attempts: 1 };
    const issue = issueFor({ ...row, message: "Hi @mujassir\n```\n<img src=x>\n### Message" }, true);
    expect(issue.body).toContain("**Name:** `'@bob'`");
    expect(issue.body).toContain("````text\nHi @mujassir\n```\n<img src=x>\n### Message\n````");
    expect(issue.labels).toContain("test");
  });
});

describe("the publish label", () => {
  const RUN = "mujassir/ios-fitness-app";

  async function hook(change: (event: any) => void = () => {}, secret = "hook"): Promise<number> {
    const inbox = outside.in(INBOX)[0];
    const event = {
      action: "labeled",
      label: { name: "publish" },
      repository: { full_name: INBOX },
      issue: { number: 1, title: inbox.title, body: inbox.body, labels: [...inbox.labels, "publish"].map((name: string) => ({ name })) },
    };
    change(event);
    const text = JSON.stringify(event);
    const encode = new TextEncoder();
    const key = await crypto.subtle.importKey("raw", encode.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const mac = [...new Uint8Array(await crypto.subtle.sign("HMAC", key, encode.encode(text)))].map((b) => b.toString(16).padStart(2, "0")).join("");
    const headers = { "X-GitHub-Event": "issues", "X-Hub-Signature-256": `sha256=${mac}` };
    return (await fetchWorker("/v1/github", { method: "POST", headers, body: text })).status;
  }

  beforeEach(async () => {
    await send(form());
  });

  it("raises an issue in the app's repository and links to it", async () => {
    expect(await hook()).toBe(202);
    const [issue] = outside.in(RUN);
    expect(issue.title).toBe("My sleep tab is empty.");
    expect(issue.labels).toEqual(["bug"]);
    expect(issue.body).toContain("It was fine yesterday.");
    expect(outside.comments).toEqual([{ issue: 1, body: `Published: https://github.com/${RUN}/issues/1` }]);
    expect(outside.labelsAdded).toEqual(["published"]);
    expect(outside.labelsRemoved).toEqual(["publish"]);
    expect(outside.tokensFor.at(-1)).toEqual({ repositories: ["ios-fitness-app"], permissions: { issues: "write" } });
  });

  it("copies no name, email, device, reference or inbox link", async () => {
    await hook();
    const all = JSON.stringify(outside.in(RUN)[0]);
    for (const hidden of ["Sam", "sam@example.com", "iPhone 16", "RUN-", "support-inbox"]) expect(all).not.toContain(hidden);
  });

  it("uses the title and message as edited", async () => {
    await hook((event) => {
      event.issue.title = "[RunCheck] Issue: Sleep tab empty";
      event.issue.body = event.issue.body.replace("It was fine yesterday.", "Edited.");
    });
    expect(outside.in(RUN)[0].title).toBe("Sleep tab empty");
    expect(outside.in(RUN)[0].body).toContain("Edited.");
  });

  it("raises it once, and gives the same link again", async () => {
    await hook();
    await hook();
    expect(outside.in(RUN)).toHaveLength(1);
    expect(outside.comments[1]).toEqual(outside.comments[0]);
  });

  it("refuses a message with an email address in it", async () => {
    await hook((event) => (event.issue.body += "\nwrite to me@example.com"));
    expect(outside.issues.has(RUN)).toBe(false);
    expect(outside.comments[0].body).toContain("email address");
    expect(outside.labelsRemoved).toEqual(["publish"]);
  });

  it("never publishes a tester's request", async () => {
    await hook((event) => (event.issue.labels = [{ name: "app: daura-ilmiyah" }, { name: "type: tester" }, { name: "publish" }]));
    expect([...outside.issues.keys()].filter((repo) => repo !== INBOX)).toEqual([]);
    expect(outside.comments[0].body).toContain("tester");
    expect(outside.labelsRemoved).toContain("publish");
  });

  it("never publishes test requests", async () => {
    await hook((event) => event.issue.labels.push({ name: "test" }));
    expect(outside.issues.has(RUN)).toBe(false);
  });

  it("says so when GitHub refuses, and can be tried again", async () => {
    outside.creating = "forbidden";
    await hook();
    expect(outside.comments[0].body).toContain("installed on");
    outside.creating = "ok";
    await hook();
    expect(outside.in(RUN)).toHaveLength(1);
  });

  it("ignores unsigned calls, other labels and other repositories", async () => {
    expect(await hook(undefined, "wrong")).toBe(401);
    expect((await fetchWorker("/v1/github", { method: "POST", body: "{}" })).status).toBe(401);
    expect(await hook((event) => (event.label.name = "bug"))).toBe(200);
    expect(await hook((event) => (event.repository.full_name = RUN))).toBe(200);
    env.GITHUB_WEBHOOK_SECRET = undefined;
    expect(await hook()).toBe(401);
    expect(outside.issues.has(RUN)).toBe(false);
  });
});

describe("after 12 months", () => {
  it("forgets the request and marks its issue", async () => {
    await send(form());
    await forgetOld(env, Date.now() + 360 * 86_400_000);
    expect(await rows()).toHaveLength(1);
    await forgetOld(env, Date.now() + 370 * 86_400_000);
    expect(await rows()).toHaveLength(0);
    expect(outside.labelsAdded).toEqual(["delete-due"]);
  });
});
