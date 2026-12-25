import { z } from "zod";
import { isValidUUID } from "@/lib/utils";

// Sanitize helper, trim whitespace + strip HTML tags, prevent XSS attack
const sanitizedString = (max: number) =>
  z
    .string()
    .max(max, `Keep it under ${max} characters`)
    .transform((s) => s.trim().replace(/<[^>]*>/g, ""));

const sanitizedTag = sanitizedString(50);

// Tags that were only spaces or markup are dropped, not kept as empty strings
const tagList = z
  .array(sanitizedTag)
  .transform((tags) => tags.filter((tag) => tag !== ""));

const budget = z
  .number()
  .int("Use a whole number")
  .positive("The budget has to be more than 0")
  .max(100_000_000, "That budget is too high");

export const friendSchema = z
  .object({
    name: sanitizedString(50).pipe(z.string().min(1, "Name is required")),

    interests: tagList.pipe(
      z
        .array(z.string())
        .min(1, "Add at least one interest")
        .max(10, "Maximum 10 interests")
    ),

    hobbies: tagList
      .pipe(z.array(z.string()).max(10, "Maximum 10 hobbies"))
      .default([]),

    dislikes: tagList
      .pipe(z.array(z.string()).max(10, "Maximum 10 dislikes"))
      .default([]),

    budgetMin: budget.nullish(),
    budgetMax: budget.nullish(),

    notes: sanitizedString(500).nullish(),

    theme: z.enum(["soft", "bold", "cute", "classic"]).default("soft"),

    currency: z.enum(["IDR", "USD", "SGD", "MYR", "EUR", "GBP"]).default("IDR"),

    // Date-only YYYY-MM-DD from <input type="date">; anything else would
    // reach new Date() as "Invalid Date" and crash the Prisma write
    validUntil: z.iso.date("Enter a valid date").nullish(),

    // Honeypot, only bots will fill this field, zod validates that it's always an empty string
    _honeypot: z.string().max(0, "Bot detected").default(""),
  })
  // Cross-field validation, requires .superRefine at the object level
  .superRefine((data, ctx) => {
    if (
      data.budgetMin != null && // != null covers both null AND undefined
      data.budgetMax != null &&
      data.budgetMin > data.budgetMax
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Min budget cannot exceed max budget",
        path: ["budgetMin"],
      });
    }
  });

// Earliest validUntil accepted when creating a friend. The server runs in
// UTC but the date picker uses the giver's local "today", which can be up to
// a day behind UTC (e.g. UTC-10 in the evening), so allow yesterday-in-UTC
// to avoid rejecting a legitimate "today" from those time zones.
export function earliestValidUntil(now: Date = new Date()): string {
  const d = new Date(now);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

export type FriendFormData = z.infer<typeof friendSchema>;

const uuidString = z.string().refine(isValidUUID, "Invalid ID");

// Input for saveGameResult. The client only says WHICH gift it grabbed (an
// index into the latest suggestion list); the server looks up the gift and
// derives the grab number itself. .strict() rejects any extra key, so a
// caller can't sneak in a giftSnapshot or grabIndex of its own.
export const saveGameResultSchema = z
  .object({
    shareToken: uuidString,
    sessionId: uuidString,
    targetIndex: z.number().int().min(0),
    // Which gift set the index belongs to, see giftSetVersion()
    giftsVersion: z.string().max(64),
  })
  .strict();

export type SaveGameResultInput = z.infer<typeof saveGameResultSchema>;
