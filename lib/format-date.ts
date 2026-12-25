// Link deadlines are whole UTC days (see lib/link-expiry.ts), so they are
// shown in UTC too. The server's own time zone would show some a day off.
export function formatDeadline(date: Date): string {
  return date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}
