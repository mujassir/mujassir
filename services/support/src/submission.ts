// Checks what the page sent. Nothing else in the service reads the raw body.

import { APPS, TYPES } from "./apps";

export const MAX_BODY = 32 * 1024;

export interface Submission {
  id: string;
  app: string;
  type: string;
  name: string;
  email: string | null;
  message: string;
  device: string | null;
  turnstileToken: string;
}

/** `field` is the form field to point at, when it is one the person can correct. */
export class Invalid extends Error {
  constructor(message: string, readonly field?: string, readonly status = 400) {
    super(message);
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@<>()[\]`"',;:\\]+@[^\s@<>()[\]`"',;:\\]+\.[^\s@<>()[\]`"',;:\\.]{2,}$/;

export async function readSubmission(request: Request): Promise<Submission> {
  if (Number(request.headers.get("Content-Length") ?? 0) > MAX_BODY) throw new Invalid("too large", undefined, 413);
  const text = await request.text();
  if (text.length > MAX_BODY) throw new Invalid("too large", undefined, 413);
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw new Invalid("expected JSON");
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new Invalid("expected a JSON object");
  return check(body as Record<string, unknown>);
}

export function check(body: Record<string, unknown>): Submission {
  const id = typeof body.id === "string" ? body.id.toLowerCase() : "";
  if (!UUID.test(id)) throw new Invalid("bad id");
  if (typeof body.app !== "string" || !APPS.has(body.app)) throw new Invalid("unknown app");
  if (typeof body.type !== "string" || !TYPES.has(body.type)) throw new Invalid("unknown type", "type");

  const tester = body.type === "tester";
  if (tester && !APPS.get(body.app)!.testing) throw new Invalid("unknown type", "type");

  const name = clean(body.name, "name", 80);
  if (!name) throw new Invalid("name missing", "name");
  const message = tester ? "Wants to join the Android test." : clean(body.message, "message", 4000, true);
  if (!message || message.length < 10) throw new Invalid("message too short", "message");
  const email = clean(body.email, "email", 254);
  if (tester && !email) throw new Invalid("email missing", "email");
  if (email && !EMAIL.test(email)) throw new Invalid("bad email", "email");

  const token = body.turnstileToken;
  if (typeof token !== "string" || !token || token.length > 2048) throw new Invalid("missing check", "turnstile", 403);
  return {
    id,
    app: body.app,
    type: body.type,
    name,
    email,
    message,
    device: clean(body.device, "device", 200),
    turnstileToken: token,
  };
}

/** Trimmed, without control characters; null when empty. */
function clean(value: unknown, field: string, max: number, lines = false): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") throw new Invalid(`bad ${field}`, field);
  let text = value.replace(/\r\n?/g, "\n");
  text = lines ? text.replace(/[^\P{Cc}\n\t]/gu, "") : text.replace(/[\p{Cc}\s]+/gu, " ");
  text = text.trim();
  if (text.length > max) throw new Invalid(`${field} too long`, field);
  return text || null;
}
