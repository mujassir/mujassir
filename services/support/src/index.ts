// Support requests from the app support pages: checked, saved, then filed as an issue in a private
// GitHub repository. Its "publish" label raises a public one. There is no way to read requests back through this service. See README.md.

import type { Env } from "./env";
import { isFromGitHub, publish, type LabelEvent } from "./publish";
import { file, fileWaiting, forgetOld, logError, save, savedReference } from "./requests";
import { Invalid, readSubmission } from "./submission";
import { isRealVisitor } from "./turnstile";

const DAILY = "41 3 * * *";
/** On mujassir.com itself, the service has only the paths under this. */
const ON_SITE = "/api/support/";

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const path = new URL(request.url).pathname;
    const pathname = path.startsWith(ON_SITE) ? `/v1/${path.slice(ON_SITE.length)}` : path;
    if (pathname === "/health" || pathname === "/v1/health") return json({ ok: true });
    if (pathname === "/v1/github" && request.method === "POST") return await fromGitHub(request, env, ctx);
    if (pathname !== "/v1/requests") return json({ error: "not found" }, 404);

    const origin = request.headers.get("Origin") ?? "";
    if (!env.ALLOWED_ORIGINS.split(",").includes(origin)) return json({ error: "not allowed" }, 403);
    const cors = { "Access-Control-Allow-Origin": origin, Vary: "Origin" };
    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: { ...cors, "Access-Control-Allow-Methods": "POST", "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Max-Age": "86400" },
      });
    }
    if (request.method !== "POST") return json({ error: "not allowed" }, 405, { ...cors, Allow: "POST" });

    try {
      return await receive(request, env, ctx, cors);
    } catch (error) {
      if (error instanceof Invalid) return json({ error: error.message, field: error.field }, error.status, cors);
      logError("could not take a request", error);
      return json({ error: "server error" }, 503, cors);
    }
  },

  async scheduled(controller: ScheduledController, env: Env): Promise<void> {
    if (controller.cron === DAILY) await forgetOld(env);
    else await fileWaiting(env);
  },
} satisfies ExportedHandler<Env>;

/** GitHub's webhook: something happened in a repository the App is installed on. */
async function fromGitHub(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const text = await request.text();
  if (!(await isFromGitHub(env, text, request.headers.get("X-Hub-Signature-256")))) return json({ error: "not allowed" }, 401);
  if (request.headers.get("X-GitHub-Event") !== "issues") return json({ ok: true });
  const event = JSON.parse(text) as LabelEvent;
  if (event.action !== "labeled" || event.label?.name !== "publish" || event.repository.full_name !== env.INBOX_REPO) return json({ ok: true });
  // GitHub waits only 10 seconds for an answer; the result is a comment on the issue.
  ctx.waitUntil(publish(env, event.issue).catch((error) => logError("could not publish an issue", error)));
  return json({ ok: true }, 202);
}

async function receive(request: Request, env: Env, ctx: ExecutionContext, cors: Record<string, string>): Promise<Response> {
  const address = request.headers.get("CF-Connecting-IP");
  if (!(await env.SEND_LIMIT.limit({ key: address ?? "unknown" })).success) {
    return json({ error: "too many requests" }, 429, { ...cors, "Retry-After": "60" });
  }
  const submission = await readSubmission(request);
  // Sent before, but the page never heard: Turnstile would refuse the same token twice.
  const earlier = await savedReference(env, submission.id);
  if (earlier) return json({ reference: earlier }, 200, cors);
  if (!(await isRealVisitor(env, submission.turnstileToken, address))) throw new Invalid("check failed", "turnstile", 403);

  const { reference, number } = await save(env, submission);
  // The person need not wait for GitHub. If this fails, the 15-minute job tries again.
  ctx.waitUntil(file(env, number).catch((error) => logError("could not file a request", error)));
  return json({ reference }, 201, cors);
}

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...headers },
  });
}
