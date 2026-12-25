"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { toThemeKey } from "@/lib/themes";

interface SavedProfile {
  id: string;
  shareToken: string;
  name: string;
  theme: string;
  createdAt: string;
}

export function saveProfileToLocalStorage(profile: SavedProfile) {
  try {
    const existing = getProfilesFromLocalStorage();
    const updated = [
      profile,
      ...existing.filter((p) => p.id !== profile.id),
    ].slice(0, 5);
    localStorage.setItem("giftclaw_profiles", JSON.stringify(updated));
  } catch {
    // Silent fail: localStorage can be disabled in private browsing
  }
}

export function getProfilesFromLocalStorage(): SavedProfile[] {
  try {
    const raw = localStorage.getItem("giftclaw_profiles");
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function removeProfileFromLocalStorage(id: string) {
  try {
    const remaining = getProfilesFromLocalStorage().filter((p) => p.id !== id);
    localStorage.setItem("giftclaw_profiles", JSON.stringify(remaining));
  } catch {
    // Silent fail: localStorage can be disabled in private browsing
  }
}

export function RecentProfiles() {
  const [profiles, setProfiles] = useState<SavedProfile[]>([]);

  useEffect(() => {
    setProfiles(getProfilesFromLocalStorage());
  }, []);

  if (profiles.length === 0) return null;

  return (
    <section className="mt-16">
      <h2 className="pixel-h2">Machines you made</h2>
      <p className="mt-1 text-sm text-ink-3">Remembered in this browser only</p>
      <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {profiles.map((p) => (
          <li key={p.id}>
            <Link
              href={`/friends/${p.id}`}
              data-cabinet={toThemeKey(p.theme)}
              className="flex min-h-14 items-center gap-3 rounded-xl border border-line bg-surface px-4 text-ink hover:border-ink-3"
            >
              <span
                aria-hidden
                className="h-6 w-6 rounded border-2 border-trim bg-cab"
              />
              <span className="min-w-0 truncate font-medium">{p.name}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
