"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { deleteFriend } from "@/lib/actions/friend";
import { removeProfileFromLocalStorage } from "@/components/recent-profiles";
import { PixelButton } from "@/components/ui/pixel-button";

const ARM_MS = 4000;
const GUARD_MS = 600;

export function DeleteProfileButton({
  id,
  name,
}: {
  id: string;
  name: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [armed, setArmed] = useState(false);
  const armedAt = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // Never leave a pending timer behind after the page is gone
  useEffect(() => () => clearTimeout(timer.current), []);

  function disarm() {
    clearTimeout(timer.current);
    setArmed(false);
  }

  // Does the actual deletion. Call this only once the user has confirmed.
  // On success it forgets the profile in this browser and goes home; on
  // failure it shows the server's message and keeps the profile.
  function runDelete() {
    setError(null);
    startTransition(async () => {
      const result = await deleteFriend(id);
      if (!result.success) {
        setError(result.error);
        return;
      }
      removeProfileFromLocalStorage(id);
      router.push("/");
    });
  }

  // Two-click confirm. The first click arms the button, the second deletes.
  // It disarms by itself after ARM_MS or when focus leaves, so it never stays
  // loaded. A second tap inside GUARD_MS is ignored, so a fast double-tap on a
  // phone cannot delete without the user reading the label.
  function handleClick() {
    if (!armed) {
      armedAt.current = Date.now();
      setArmed(true);
      timer.current = setTimeout(disarm, ARM_MS);
      return;
    }
    if (Date.now() - armedAt.current < GUARD_MS) return;
    disarm();
    runDelete();
  }

  return (
    <div className="space-y-2">
      <PixelButton
        onClick={handleClick}
        onBlur={disarm}
        disabled={pending}
        className={`w-full ${armed ? "bg-red-600 text-white" : "bg-transparent text-red-300"}`}
      >
        {pending
          ? "DELETING..."
          : armed
            ? `TAP AGAIN TO DELETE ${name.toUpperCase()}`
            : "🗑️ DELETE PROFILE"}
      </PixelButton>
      {armed && (
        <p role="status" className="font-body text-xs text-red-300">
          This permanently deletes the profile, its gift ideas and results.
        </p>
      )}
      {error && (
        <p role="alert" className="font-body text-xs text-red-300">
          {error}
        </p>
      )}
    </div>
  );
}
