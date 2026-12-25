import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";
import { THEMES, type ThemeKey } from "@/lib/themes";
import { PrizeBox } from "@/components/claw-machine/prize-box";
import { HeroMachine } from "@/components/hero-machine";
import { RecentProfiles } from "@/components/recent-profiles";
import { ThemedPage } from "@/components/themed-page";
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
      <Ticker />

      <section className="grid items-center gap-x-12 gap-y-14 pt-12 lg:grid-cols-2">
        <div className="text-center lg:text-left">
          <h1 className="font-display text-[2rem] leading-tight text-white sm:text-5xl sm:leading-tight [text-shadow:4px_4px_0_rgb(0_0_0/0.45)]">
            GIFT <span className="text-title">CLAW</span>
          </h1>
          <p className="mt-3 font-display text-xs leading-relaxed text-ink-2">
            Arcade Edition
          </p>
          <p className="mx-auto mt-6 max-w-md text-lg text-ink-2 lg:mx-0">
            Tell us about a friend and we fill a claw machine with eight gift
            ideas. They play three rounds and only get clues. You find out what
            to buy.
          </p>
          <ButtonLink
            href="/friends/new"
            className="mt-8 min-h-14 px-8 text-sm!"
          >
            Find a gift
          </ButtonLink>
          <p className="mt-4 text-sm text-ink-3">Free, no account</p>
        </div>
        <HeroMachine />
      </section>

      <RecentProfiles />

      <section className="mt-20">
        <h2 className="pixel-h1">How to play</h2>
        <ol className="mt-6 grid gap-3 sm:grid-cols-2">
          {STEPS.map(({ title, text }, i) => (
            <li
              key={title}
              className="flex gap-5 rounded-lg border border-line bg-surface p-5"
            >
              <span
                aria-hidden
                className="font-display text-sm leading-relaxed text-title"
              >
                0{i + 1}
              </span>
              <div className="min-w-0">
                <h3 className="font-display text-xs leading-relaxed wrap-anywhere">
                  {title}
                </h3>
                <p className="mt-2 text-ink-2">{text}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="mt-20">
        <h2 className="pixel-h1">4 themes</h2>
        <p className="mt-2 text-ink-2">
          Pick the one that suits your friend. The music changes with it.
        </p>
        <ul className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
          {(Object.keys(THEMES) as ThemeKey[]).map((theme, i) => (
            <li
              key={theme}
              data-cabinet={theme}
              className="overflow-hidden rounded-lg border-4 border-trim bg-marquee text-marquee-ink"
            >
              <div className="relative flex aspect-square items-end justify-center gap-1.5 scene pb-2">
                <div className="absolute inset-x-0 bottom-0 h-4 bg-floor" />
                {[0, 1, 2].map((n) => (
                  <PrizeBox
                    key={n}
                    tone={i * 2 + n}
                    className="relative w-1/4"
                  />
                ))}
              </div>
              <p className="px-3 py-3 font-display text-[0.6875rem] leading-relaxed">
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

const SIGN = ["Insert coin to play", "Three grabs each", "Clues, no spoilers"];

// The LED strip above the machine. It holds two copies, so the loop has no seam
function Ticker() {
  const half = [...SIGN, ...SIGN];
  return (
    <div
      aria-hidden
      className="mt-4 overflow-hidden rounded-sm border-2 border-trim bg-black py-2.5"
    >
      <div className="flex w-max animate-ticker font-display text-[0.6875rem] uppercase text-title hover:[animation-play-state:paused]">
        {[...half, ...half].map((text, i) => (
          <span key={i} className="flex items-center px-6">
            {text}
            <span className="ml-12 h-1.5 w-1.5 bg-trim" />
          </span>
        ))}
      </div>
    </div>
  );
}
