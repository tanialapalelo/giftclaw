// The one-shot migrate job installs the Prisma CLI from deploy/migrate with
// its own lockfile. If its versions drift from the app's, `prisma migrate
// deploy` would run a different CLI than the one the migrations were written
// with. This keeps them in step.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

function readJson(...parts: string[]) {
  return JSON.parse(
    readFileSync(path.join(process.cwd(), ...parts), "utf8")
  ) as { version?: string; dependencies?: Record<string, string> };
}

describe("deploy/migrate tools manifest", () => {
  const tools = readJson("deploy", "migrate", "package.json");

  it.each(["prisma", "dotenv"])(
    "pins %s to the version the app installed",
    (name) => {
      const installed = readJson("node_modules", name, "package.json").version;
      expect(tools.dependencies?.[name]).toBe(installed);
    }
  );
});
