import { describe, it, expect } from "vitest";
import {
  scrubFields,
  scrubSentryEvent,
  scrubString,
  serializeError,
} from "@/lib/privacy";

const FRIEND_ID = "a3f2c1d0-4e5f-4a6b-8c9d-0e1f2a3b4c5d";

describe("scrubString", () => {
  it("replaces UUIDs, emails and IPv4 addresses", () => {
    const out = scrubString(
      `GET /friends/${FRIEND_ID} from 203.0.113.9 by someone@example.com`
    );
    expect(out).toBe("GET /friends/[id] from [ip] by [email]");
  });

  it("truncates long strings", () => {
    expect(scrubString("x".repeat(1000), 20)).toBe(`${"x".repeat(20)}...`);
  });
});

describe("serializeError", () => {
  it("scrubs the message and keeps only stack frames", () => {
    const error = new Error(`lookup failed for ${FRIEND_ID}`);
    const out = serializeError(error);
    expect(out.message).toBe("lookup failed for [id]");
    expect(out.stack).not.toContain("lookup failed");
    expect(out.stack).toContain("at ");
  });

  it("never reproduces a Prisma error message, which can echo query arguments", () => {
    class PrismaClientValidationError extends Error {}
    const error = new PrismaClientValidationError(
      'Invalid `prisma.friend.create()` invocation: { data: { name: "Secret Sam", notes: "owes money" } }'
    );
    error.name = "PrismaClientValidationError";
    const serialized = JSON.stringify(serializeError(error));
    expect(serialized).not.toContain("Secret Sam");
    expect(serialized).not.toContain("owes money");
    expect(serialized).toContain("PrismaClientValidationError");
  });

  it("keeps a string error code", () => {
    const error = Object.assign(new Error("boom"), { code: "P2002" });
    expect(serializeError(error).code).toBe("P2002");
  });

  it("does not echo a thrown non-error value", () => {
    expect(JSON.stringify(serializeError("name: Secret Sam"))).not.toContain(
      "Secret"
    );
  });
});

describe("scrubFields", () => {
  it("blanks fields with sensitive names, however deeply nested", () => {
    const out = scrubFields({
      action: "save",
      name: "Secret Sam",
      friend: { notes: "likes tea", interests: ["x"], theme: "bold" },
    });
    expect(out.action).toBe("save");
    expect(out.name).toBe("[redacted]");
    expect(out.friend).toEqual({
      notes: "[redacted]",
      interests: "[redacted]",
      theme: "bold",
    });
  });

  it("scrubs UUIDs inside ordinary string fields", () => {
    expect(scrubFields({ path: `/play/${FRIEND_ID}` }).path).toBe("/play/[id]");
  });

  it("serializes err and error fields", () => {
    const out = scrubFields({ err: new Error(`x ${FRIEND_ID}`) });
    expect((out.err as { message: string }).message).toBe("x [id]");
  });
});

describe("scrubSentryEvent", () => {
  const event = {
    event_id: "0123456789abcdef0123456789abcdef",
    user: { ip_address: "203.0.113.9", id: "u1" },
    request: {
      url: `https://giftclaw.example/friends/${FRIEND_ID}`,
      headers: { cookie: "session=1", "x-real-ip": "203.0.113.9" },
      cookies: { a: "b" },
      data: { name: "Secret Sam" },
      query_string: `token=${FRIEND_ID}`,
      method: "POST",
    },
    transaction: `/play/${FRIEND_ID}`,
    sdk: { name: "sentry.javascript.nextjs" },
    exception: {
      values: [
        {
          type: "PrismaClientKnownRequestError",
          value: 'Invalid invocation { name: "Secret Sam" }',
        },
        { type: "Error", value: `failed for ${FRIEND_ID}` },
      ],
    },
    breadcrumbs: [
      { category: "fetch", data: { url: `/friends/${FRIEND_ID}/gifts` } },
    ],
  };

  it("removes the user, cookies, headers, body and query string", () => {
    const out = scrubSentryEvent(event);
    expect(out.user).toBeUndefined();
    expect(out.request).toEqual({
      url: "https://giftclaw.example/friends/[id]",
      method: "POST",
    });
  });

  it("scrubs capability URLs everywhere, and drops Prisma messages", () => {
    const serialized = JSON.stringify(scrubSentryEvent(event));
    expect(serialized).not.toContain(FRIEND_ID);
    expect(serialized).not.toContain("Secret Sam");
    expect(serialized).not.toContain("203.0.113.9");
    expect(serialized).toContain("/play/[id]");
  });

  it("keeps ids Sentry needs and generic fields named 'name'", () => {
    const out = scrubSentryEvent(event);
    expect(out.event_id).toBe(event.event_id);
    expect(out.sdk).toEqual({ name: "sentry.javascript.nextjs" });
  });

  it("does not mutate the original event", () => {
    scrubSentryEvent(event);
    expect(event.user.id).toBe("u1");
    expect(event.request.url).toContain(FRIEND_ID);
  });
});
