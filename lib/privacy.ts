// Scrubbing helpers shared by the structured logger and the Sentry hooks, so
// neither can carry personal data or capability tokens off the box.
//
// What counts as sensitive here:
//   - UUIDs: friend ids and share tokens are capability URLs. Anyone holding
//     one can open the page, so they must never sit in a log line or event.
//   - email addresses and IPv4 addresses that end up inside error text.
//   - Prisma error messages: they can echo the arguments of the failed query
//     (friend names, interests, notes), so they are dropped, not scrubbed.

const UUID_RE =
  /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const IPV4_RE = /\b(?:\d{1,3}\.){3}\d{1,3}\b/g;

const DEFAULT_MAX_LENGTH = 500;

// Keys whose values are identifiers or timestamps that must stay intact for
// Sentry to work. None of them can hold a dashed UUID or personal data.
const PASSTHROUGH_KEYS = new Set([
  "event_id",
  "trace_id",
  "span_id",
  "parent_span_id",
  "release",
  "timestamp",
  "start_timestamp",
]);

// Field names that must never be logged, whatever their value.
const SENSITIVE_FIELD_NAMES = new Set([
  "name",
  "notes",
  "interests",
  "hobbies",
  "dislikes",
  "email",
  "ip",
  "token",
  "sharetoken",
  "friendid",
  "password",
  "secret",
  "authorization",
  "cookie",
  "giftsnapshot",
]);

export function scrubString(
  input: string,
  maxLength: number = DEFAULT_MAX_LENGTH
): string {
  const scrubbed = input
    .replace(UUID_RE, "[id]")
    .replace(EMAIL_RE, "[email]")
    .replace(IPV4_RE, "[ip]");
  return scrubbed.length > maxLength
    ? `${scrubbed.slice(0, maxLength)}...`
    : scrubbed;
}

export function isSensitiveFieldName(key: string): boolean {
  return SENSITIVE_FIELD_NAMES.has(key.toLowerCase());
}

type ScrubOptions = {
  // Blank out values stored under sensitive field names ("name", "notes"...).
  // On for log fields, off for Sentry events, where "name" is also an SDK or
  // OS name that must survive.
  redactKeys?: boolean;
};

// Recursively scrubs every string in a value. Objects are copied, never
// mutated. Depth is capped so a cyclic structure cannot hang a log call.
export function scrubValue(
  value: unknown,
  options: ScrubOptions = {},
  depth = 0
): unknown {
  if (typeof value === "string") return scrubString(value, 2000);
  if (value === null || typeof value !== "object") return value;
  if (depth >= 8) return "[truncated]";
  if (Array.isArray(value)) {
    return value.map((v) => scrubValue(v, options, depth + 1));
  }

  const out: Record<string, unknown> = {};
  for (const [key, v] of Object.entries(value)) {
    if (PASSTHROUGH_KEYS.has(key)) out[key] = v;
    else if (options.redactKeys && isSensitiveFieldName(key)) {
      out[key] = "[redacted]";
    } else out[key] = scrubValue(v, options, depth + 1);
  }
  return out;
}

export type SerializedError = {
  name: string;
  message: string;
  code?: string;
  stack?: string;
};

// Turns any thrown value into a log-safe shape. The stack keeps only the
// "at ..." frames: the first lines of `error.stack` repeat the message.
export function serializeError(error: unknown): SerializedError {
  if (!(error instanceof Error)) {
    return { name: "NonError", message: "[non-error value thrown]" };
  }

  const code =
    "code" in error && typeof error.code === "string" ? error.code : undefined;
  const isPrisma = error.name.startsWith("PrismaClient");

  const frames = (error.stack ?? "")
    .split("\n")
    .filter((line) => line.trimStart().startsWith("at "))
    .slice(0, 8)
    .join("\n");

  return {
    name: error.name,
    message: isPrisma
      ? "[redacted: database client error]"
      : scrubString(error.message, 300),
    ...(code ? { code } : {}),
    ...(frames ? { stack: scrubString(frames, 2000) } : {}),
  };
}

// Log-field variant: `err` / `error` fields become a serialized error, fields
// with a sensitive name are blanked, everything else is scrubbed.
export function scrubFields(
  fields: Record<string, unknown>
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(fields)) {
    if (key === "err" || key === "error") out[key] = serializeError(value);
    else if (isSensitiveFieldName(key)) out[key] = "[redacted]";
    else out[key] = scrubValue(value, { redactKeys: true });
  }
  return out;
}

type EventLike = Record<string, unknown>;

// Sentry beforeSend / beforeSendTransaction hook body. Removes everything
// request-shaped (cookies, headers, bodies, query strings, the user), then
// scrubs every remaining string. Capability URLs such as /friends/<uuid> and
// /play/<uuid> come out as /friends/[id] and /play/[id].
export function scrubSentryEvent<T extends object>(event: T): T {
  const copy = JSON.parse(JSON.stringify(event)) as EventLike;

  const exception = copy.exception as
    | { values?: { type?: string; value?: string }[] }
    | undefined;
  for (const entry of exception?.values ?? []) {
    if (entry.type?.startsWith("PrismaClient")) {
      entry.value = "[redacted: database client error]";
    }
  }

  const scrubbed = scrubValue(copy) as EventLike;

  delete scrubbed.user;
  const request = scrubbed.request as EventLike | undefined;
  if (request) {
    delete request.cookies;
    delete request.headers;
    delete request.data;
    delete request.query_string;
    delete request.env;
  }

  return scrubbed as T;
}
