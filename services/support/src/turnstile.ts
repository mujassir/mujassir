// Cloudflare Turnstile: is a real visitor sending this?

import type { Env } from "./env";

const VERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

/** False when the visitor failed. Throws when Turnstile could not be asked. */
export async function isRealVisitor(env: Env, token: string, address: string | null): Promise<boolean> {
  if (!env.TURNSTILE_SECRET) throw new Error("TURNSTILE_SECRET is not set");
  const response = await fetch(VERIFY, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ secret: env.TURNSTILE_SECRET, response: token, ...(address ? { remoteip: address } : {}) }),
    signal: AbortSignal.timeout(10_000),
  });
  if (response.status >= 500) throw new Error(`Turnstile answered ${response.status}`);
  const result = (await response.json()) as { success?: boolean; hostname?: string; action?: string; "error-codes"?: string[] };
  const errors = result["error-codes"] ?? [];
  // Our setup or their outage, not the visitor's fault.
  if (errors.some((code) => /secret|internal-error/.test(code))) throw new Error(`Turnstile: ${errors.join(", ")}`);
  if (result.success !== true) return false;
  if (!env.TURNSTILE_HOSTNAMES) return true;
  return env.TURNSTILE_HOSTNAMES.split(",").includes(result.hostname ?? "") && result.action === "support";
}
