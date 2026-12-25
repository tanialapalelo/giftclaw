"use client";

import { PrizeBox } from "@/components/claw-machine/prize-box";
import { THEMES, type ThemeKey } from "@/lib/themes";

export function ThemePicker({
  value,
  onChange,
}: {
  value: ThemeKey;
  onChange: (theme: ThemeKey) => void;
}) {
  return (
    <fieldset>
      <legend className="mb-2 font-semibold">
        Pick a vibe for their claw machine
      </legend>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,8rem),1fr))] gap-3 min-[420px]:grid-cols-2">
        {(Object.keys(THEMES) as ThemeKey[]).map((theme, i) => (
          <label
            key={theme}
            className="flex cursor-pointer items-center gap-3 rounded-xl border border-line bg-surface p-2.5 has-checked:border-accent has-checked:shadow-[inset_0_0_0_1px_var(--accent)] has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink"
          >
            <input
              type="radio"
              name="theme"
              value={theme}
              checked={value === theme}
              onChange={() => onChange(theme)}
              className="sr-only"
            />
            <span
              data-cabinet={theme}
              aria-hidden
              className="shrink-0 overflow-hidden rounded border-2 border-trim"
            >
              <span className="flex h-12 w-12 items-end justify-center scene pb-0.5">
                <PrizeBox tone={i * 2} className="w-7" />
              </span>
            </span>
            <span className="min-w-0 leading-tight">
              <span className="block font-medium">{THEMES[theme].label}</span>
              <span className="mt-0.5 hidden text-sm text-ink-3 sm:block">
                {THEMES[theme].hint}
              </span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
