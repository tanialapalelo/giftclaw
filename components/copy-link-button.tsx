"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";

export function CopyLinkButton({ path }: { path: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const [url, setUrl] = useState(path);
  const inputRef = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    setUrl(`${window.location.origin}${path}`);
    return () => clearTimeout(timer.current);
  }, [path]);

  const handleCopy = async () => {
    clearTimeout(timer.current);
    try {
      await navigator.clipboard.writeText(url);
      setState("copied");
      timer.current = setTimeout(() => setState("idle"), 2000);
    } catch {
      // Some in-app browsers block the clipboard: leave the link selected
      inputRef.current?.select();
      setState("failed");
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-col gap-3 sm:flex-row">
        <input
          ref={inputRef}
          readOnly
          value={url}
          aria-label="Play link"
          onFocus={(e) => e.currentTarget.select()}
          className="min-h-11 min-w-0 flex-1 rounded-lg border border-line bg-field px-3 text-sm text-ink-2"
        />
        <Button onClick={handleCopy} className="shrink-0">
          {state === "copied" ? (
            <Check aria-hidden size={18} />
          ) : (
            <Copy aria-hidden size={18} />
          )}
          {state === "copied" ? "Copied" : "Copy link"}
        </Button>
      </div>
      <p role="status" className="text-sm text-ink-2 empty:hidden">
        {state === "failed" && "Couldn't copy it for you. Copy the link above."}
      </p>
    </div>
  );
}
