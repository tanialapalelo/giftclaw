// The claw must visibly hold the prize all the way to the chute. The unit tests
// cover the positions the code asks for; this checks what the browser paints,
// frame by frame, including the CSS transitions in between.
import { test, expect } from "@playwright/test";

type Frame = { phase: string; dx: number; dy: number; onTop: boolean };

test("the claw holds the prize until it is over the chute", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByText("Line up the claw")).toBeVisible();

  await page.getByRole("button", { name: "Move claw right" }).click();
  await page.getByRole("button", { name: "Grab", exact: true }).click();

  const frames = await page.evaluate(
    () =>
      new Promise<Frame[]>((resolve) => {
        const seen: Frame[] = [];
        const stage = document.querySelector(".claw-stage")!;
        const status =
          stage.parentElement!.parentElement!.querySelector("[role=status]")!;
        const unit = stage.clientWidth / 100;
        const tick = () => {
          const phase = status.textContent ?? "";
          const prize = stage.querySelector("[data-testid=held-prize]");
          const claw = stage.querySelector("[data-testid=claw]")!;
          if (phase === "Into the chute") return resolve(seen);
          if (
            phase !== "Going down" &&
            phase !== "Line up the claw, then grab"
          ) {
            if (!prize) {
              seen.push({ phase, dx: 999, dy: 999, onTop: false });
            } else {
              const p = prize.getBoundingClientRect();
              const c = claw.getBoundingClientRect();
              const z = Number(getComputedStyle(prize).zIndex);
              const others = [
                ...stage.querySelectorAll("[data-testid=prize]"),
              ].map((el) => Number(getComputedStyle(el).zIndex));
              seen.push({
                phase,
                dx: (p.left + p.width / 2 - c.left) / unit,
                dy: (p.top - c.top) / unit,
                onTop: others.every((other) => z > other),
              });
            }
          }
          requestAnimationFrame(tick);
        };
        tick();
      })
  );

  expect(new Set(frames.map((f) => f.phase))).toEqual(
    new Set(["Got hold of one", "Coming up", "Hold on tight"])
  );
  for (const frame of frames) {
    expect(Math.abs(frame.dx), JSON.stringify(frame)).toBeLessThan(1);
    // 9 units below the hub, see GRIP in lib/claw-geometry.ts
    expect(Math.abs(frame.dy - 9), JSON.stringify(frame)).toBeLessThan(1);
    expect(frame.onTop, JSON.stringify(frame)).toBe(true);
  }

  // Ready for another go
  await expect(page.getByText("Line up the claw")).toBeVisible();
});

test("a phone on its side shows the machine and its controls together", async ({
  page,
}) => {
  await page.setViewportSize({ width: 667, height: 375 });
  await page.goto("/");
  const stage = page.locator(".claw-stage").first();
  const grab = page.getByRole("button", { name: "Grab", exact: true });
  await stage.scrollIntoViewIfNeeded();

  await expect(stage).toBeInViewport({ ratio: 1 });
  await expect(grab).toBeInViewport({ ratio: 1 });
});
