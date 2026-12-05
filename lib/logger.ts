import { scrubFields } from "@/lib/privacy";

// Structured logging: one JSON object per line on stdout/stderr, which is
// what `docker logs` and journald collect. Every field goes through the
// privacy scrubber, so a careless `logger.error("x", { friend })` cannot put
// a name, note, share token or IP into the logs.
//
//   logger.error("gemini call failed", { err: error, action: "getGifts" })
//
// Fields named `err` or `error` are serialized with serializeError (message
// scrubbed, Prisma messages dropped, stack reduced to frames).

type Level = "debug" | "info" | "warn" | "error";

const LEVELS: Record<Level, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

function threshold(): number {
  const configured = process.env.LOG_LEVEL?.toLowerCase();
  if (configured && configured in LEVELS) return LEVELS[configured as Level];
  return LEVELS.info;
}

function write(level: Level, msg: string, fields: Record<string, unknown>) {
  if (LEVELS[level] < threshold()) return;

  const line = JSON.stringify({
    level,
    time: new Date().toISOString(),
    msg,
    ...scrubFields(fields),
  });

  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}

export const logger = {
  debug: (msg: string, fields: Record<string, unknown> = {}) =>
    write("debug", msg, fields),
  info: (msg: string, fields: Record<string, unknown> = {}) =>
    write("info", msg, fields),
  warn: (msg: string, fields: Record<string, unknown> = {}) =>
    write("warn", msg, fields),
  error: (msg: string, fields: Record<string, unknown> = {}) =>
    write("error", msg, fields),
};
