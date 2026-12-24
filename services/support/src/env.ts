export interface Env {
  DB: D1Database;
  /** Per internet address. */
  SEND_LIMIT: RateLimit;
  /** Sites whose pages may send, with commas. */
  ALLOWED_ORIGINS: string;
  /** Hostnames a Turnstile token must come from, with commas. Empty only with Turnstile's test keys. */
  TURNSTILE_HOSTNAMES: string;
  /** The private repository that gets one issue per request. */
  INBOX_REPO: string;
  /** "true" on staging and local: issues get the "test" label. */
  TEST_REQUESTS: string;
  /** Secrets: `wrangler secret put <NAME>`. */
  TURNSTILE_SECRET?: string;
  GITHUB_APP_ID?: string;
  /** The .pem file GitHub gives you, as it is. */
  GITHUB_APP_KEY?: string;
  /** The secret typed into the GitHub App's webhook settings. */
  GITHUB_WEBHOOK_SECRET?: string;
}
