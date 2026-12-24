import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";
import { THEMES, type ThemeKey } from "@/lib/themes";
import { PrizeBox } from "@/components/claw-machine/prize-box";
import { HeroMachine } from "@/components/hero-machine";
import { RecentProfiles } from "@/components/recent-profiles";
import { SiteHeader, ThemedPage } from "@/components/themed-page";
import { ButtonLink } from "@/components/ui/button";

export const dynamic = "force-dynamic";

// Below this the counter says more about us than about the product
const MIN_COUNT_TO_SHOW = 50;

async function getTotalCount() {
  try {
    return await prisma.friend.count();
  } catch (error) {
    // The counter is decoration: hide it rather than break the landing page
    logger.error("could not load the profile counter", { err: error });
    return 0;
  }
}

const STEPS = [
  {
    title: "Describe your friend",
    text: "Interests, hobbies, things they can't stand, and what you want to spend.",
  },
  {
    title: "Check the eight ideas",
    text: "Google's Gemini writes them from what you told us. Edit the profile if they miss.",
  },
  {
    title: "Send the machine",
    text: "Your friend opens a link and gets three grabs. Every box holds a clue.",
  },
  {
    title: "Buy what they caught",
    text: "You see the real gift behind each grab. They stay surprised.",
  },
];

export default async function HomePage() {
  const totalCount = await getTotalCount();

  return (
    <ThemedPage wide>
      <SiteHeader>
        <ButtonLink href="/friends/new" variant="secondary">
          Make a machine
        </ButtonLink>
      </SiteHeader>

      <section className="grid items-center gap-12 pt-2 lg:grid-cols-2 lg:pt-6">
        <div>
          <h1 className="font-display text-5xl leading-[1.05] text-balance sm:text-6xl">
            Let them grab their own gift
          </h1>
          <p className="mt-5 max-w-md text-lg text-ink-2">
            Tell us about a friend and we fill a claw machine with eight gift
            ideas. They play three rounds and only get clues. You find out what
            to buy.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-4">
            <ButtonLink href="/friends/new" className="px-7 text-lg">
              Fill a machine
            </ButtonLink>
            <p className="text-ink-3">Free, no account</p>
          </div>
        </div>
        <HeroMachine />
      </section>

      <RecentProfiles />

      <section className="mt-20">
        <h2 className="font-display text-3xl">How it works</h2>
        <ol className="mt-6 grid gap-x-8 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map(({ title, text }, i) => (
            <li key={title}>
              <span
                aria-hidden
                className="flex h-10 w-10 items-center justify-center rounded-full border-2 border-accent-deep bg-accent font-display text-lg text-accent-ink"
              >
                {i + 1}
              </span>
              <h3 className="mt-3 text-lg font-semibold">{title}</h3>
              <p className="mt-1 text-ink-2">{text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="mt-20">
        <h2 className="font-display text-3xl">Four cabinets to choose from</h2>
        <p className="mt-2 text-ink-2">
          Pick the one that suits your friend. The music changes with it.
        </p>
        <ul className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
          {(Object.keys(THEMES) as ThemeKey[]).map((theme, i) => (
            <li
              key={theme}
              data-cabinet={theme}
              className="rounded-xl bg-cab p-2.5 text-cab-ink shadow-[0_5px_0_var(--cab-deep)]"
            >
              <div className="flex h-28 items-end justify-center gap-1.5 overflow-hidden rounded-md border-4 border-cab-deep bg-glass">
                {[0, 1, 2].map((n) => (
                  <PrizeBox key={n} tone={i * 2 + n} className="w-1/4" />
                ))}
              </div>
              <p className="px-1 pb-1 pt-2.5 font-semibold leading-tight">
                {THEMES[theme].label}
              </p>
            </li>
          ))}
        </ul>
      </section>

      <footer className="mt-20 flex flex-wrap justify-between gap-2 border-t border-line pt-6 text-sm text-ink-3">
        <p>
          What you write about a friend is sent to Google&apos;s AI, minus their
          name
        </p>
        {totalCount >= MIN_COUNT_TO_SHOW && (
          <p>{totalCount.toLocaleString("en-GB")} machines filled so far</p>
        )}
      </footer>
    </ThemedPage>
  );
}
