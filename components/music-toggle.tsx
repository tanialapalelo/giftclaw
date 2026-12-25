"use client";

import { Volume2, VolumeX } from "lucide-react";

export function MusicToggle({
  isMuted,
  onToggle,
}: {
  isMuted: boolean;
  onToggle: () => void;
}) {
  const Icon = isMuted ? VolumeX : Volume2;
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={isMuted ? "Unmute music" : "Mute music"}
      className="flex h-11 w-11 items-center justify-center rounded-lg border border-line bg-surface text-ink hover:bg-field"
    >
      <Icon aria-hidden size={20} />
    </button>
  );
}
