import { NextResponse } from "next/server";
import { checkHealth } from "@/lib/health";

export const dynamic = "force-dynamic";

// Public, unauthenticated readiness probe for the Docker healthcheck, the
// deploy script and an uptime monitor. It reports booleans only: no data, no
// versions, no error text. 503 only when the database is unreachable; a Redis
// outage is "degraded" and still 200, because the app keeps working and a
// restart would not fix Redis.
export async function GET() {
  const report = await checkHealth();
  return NextResponse.json(report, {
    status: report.status === "down" ? 503 : 200,
    headers: { "Cache-Control": "no-store" },
  });
}
