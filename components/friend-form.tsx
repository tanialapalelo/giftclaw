"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createFriend, updateFriend } from "@/lib/actions/friend";
import { saveProfileToLocalStorage } from "@/components/recent-profiles";
import { ThemePicker } from "@/components/theme-picker";
import { Button } from "@/components/ui/button";
import { X } from "lucide-react";
import type { ThemeKey } from "@/lib/themes";
import { CURRENCIES } from "@/lib/currency";
import type { CurrencyCode } from "@/lib/currency";

const FIELD =
  "w-full min-w-0 rounded-lg border border-line bg-field px-4 py-3 text-base text-ink placeholder:text-ink-3 disabled:opacity-60";

const toNumber = (value: FormDataEntryValue | null) =>
  value ? Number(value) : null;

function FieldError({
  errors,
  className = "mt-2",
}: {
  errors?: string[];
  className?: string;
}) {
  if (!errors?.length) return null;
  return (
    <p role="alert" className={`${className} text-sm font-medium text-danger`}>
      {errors[0]}
    </p>
  );
}

function TagInput({
  label,
  placeholder,
  tags,
  onAdd,
  onRemove,
  disabled,
}: {
  label: string;
  placeholder: string;
  tags: string[];
  onAdd: (tag: string) => void;
  onRemove: (index: number) => void;
  disabled?: boolean;
}) {
  const [input, setInput] = useState("");
  const inputId = useId();
  const commit = () => {
    const tag = input.trim();
    // Skip duplicates so each tag can identify its own chip
    if (tag && !tags.includes(tag)) onAdd(tag);
    setInput("");
  };
  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if ((e.key === "Enter" || e.key === ",") && input.trim()) {
      e.preventDefault();
      commit();
    }
  };
  return (
    <div>
      <label htmlFor={inputId} className="mb-2 block font-semibold">
        {label}
      </label>
      <div
        className={`flex flex-wrap gap-2 rounded-lg border border-line bg-field p-2 focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-ink ${
          disabled ? "opacity-60" : ""
        }`}
      >
        {tags.map((tag, i) => (
          <span
            key={tag}
            className="flex min-h-9 items-center rounded-md bg-page pl-3 text-ink last:pr-3 has-[button]:pr-0"
          >
            {tag}
            {!disabled && (
              <button
                type="button"
                onClick={() => onRemove(i)}
                aria-label={`Remove ${tag}`}
                className="flex h-9 w-9 items-center justify-center text-ink-3 hover:text-ink"
              >
                <X aria-hidden size={16} />
              </button>
            )}
          </span>
        ))}
        {!disabled && (
          <input
            id={inputId}
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            // Keep a word that was typed but never confirmed with Enter
            onBlur={commit}
            placeholder={tags.length === 0 ? placeholder : ""}
            className="min-h-9 min-w-32 flex-1 bg-transparent px-2 text-base text-ink outline-none placeholder:text-ink-3"
          />
        )}
      </div>
      <p className="mt-2 text-sm text-ink-3">
        {disabled
          ? "Locked, see the note above"
          : "Press Enter or comma after each one"}
      </p>
    </div>
  );
}

export function FriendForm({
  initialData,
  friendId,
  hasPlayed = false,
}: {
  initialData?: {
    name: string;
    interests: string[];
    hobbies: string[];
    dislikes: string[];
    budgetMin: number | null;
    budgetMax: number | null;
    notes: string | null;
    theme: ThemeKey;
    currency?: string;
    validUntil?: string | Date | null;
  };
  friendId?: string;
  // True once the friend has played at least once - gift-relevant fields
  // get locked so B's in-progress prize pool doesn't change under them
  hasPlayed?: boolean;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [theme, setTheme] = useState<ThemeKey>(initialData?.theme ?? "bold");
  const [currency, setCurrency] = useState<CurrencyCode>(
    (initialData?.currency as CurrencyCode) ?? "IDR"
  );
  const [interests, setInterests] = useState<string[]>(
    initialData?.interests ?? []
  );
  const [hobbies, setHobbies] = useState<string[]>(initialData?.hobbies ?? []);
  const [dislikes, setDislikes] = useState<string[]>(
    initialData?.dislikes ?? []
  );
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [validUntil, setValidUntil] = useState<string>(
    initialData?.validUntil
      ? new Date(initialData.validUntil).toISOString().split("T")[0]
      : ""
  );

  const isEditMode = !!friendId;
  const locked = isEditMode && hasPlayed;

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFormError(null);
    setErrors({});
    const formData = new FormData(e.currentTarget);

    const data = {
      name: formData.get("name") as string,
      interests,
      hobbies,
      dislikes,
      // Locked inputs are disabled, and those are missing from FormData
      budgetMin: locked
        ? (initialData?.budgetMin ?? null)
        : toNumber(formData.get("budgetMin")),
      budgetMax: locked
        ? (initialData?.budgetMax ?? null)
        : toNumber(formData.get("budgetMax")),
      notes: locked
        ? (initialData?.notes ?? null)
        : (formData.get("notes") as string) || null,
      theme,
      currency,
      validUntil: validUntil || null,
      _honeypot: formData.get("_honeypot") as string,
    };

    startTransition(async () => {
      // Edit mode → updateFriend, Create mode → createFriend
      const result = isEditMode
        ? await updateFriend(friendId, data)
        : await createFriend(data);

      if ("error" in result) {
        if (typeof result.error === "string") {
          setFormError(result.error);
        } else {
          setErrors(result.error as Record<string, string[]>);
        }
        return;
      }

      if (!isEditMode) {
        saveProfileToLocalStorage({
          id: result.id,
          shareToken: result.shareToken,
          name: result.name,
          theme: result.theme,
          createdAt: new Date().toISOString(),
        });
      }

      // After a save that invalidated the cached gift suggestions, send the
      // gift-giver to the gifts page so it triggers (and shows) the real
      // regeneration - loading /friends/[id] alone wouldn't touch the cache.
      const destination =
        isEditMode && "regenerated" in result && result.regenerated
          ? `/friends/${result.id}/gifts`
          : `/friends/${result.id}`;

      router.push(destination);
    });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-7">
      <div aria-hidden="true" style={{ position: "absolute", left: "-9999px" }}>
        <input name="_honeypot" type="text" tabIndex={-1} autoComplete="off" />
      </div>

      {locked && (
        <div className="rounded-xl border border-accent bg-surface p-4 text-ink-2">
          Your friend already started playing, so interests, hobbies, dislikes,
          budget, currency, and notes are locked to keep their remaining draws
          from a different prize pool. You can still update the name, theme, or
          deadline.
        </div>
      )}

      {formError && (
        <div
          role="alert"
          className="rounded-xl border border-danger bg-surface p-4 font-medium text-danger"
        >
          {formError}
        </div>
      )}

      <div>
        <label htmlFor="friend-name" className="mb-2 block font-semibold">
          Friend&apos;s Name
        </label>
        <input
          id="friend-name"
          name="name"
          type="text"
          placeholder="Sarah"
          defaultValue={initialData?.name ?? ""}
          className={FIELD}
        />
        <FieldError errors={errors.name} />
      </div>

      <TagInput
        label="Interests"
        placeholder="gaming, cooking, ceramics"
        tags={interests}
        onAdd={(t) => setInterests((prev) => [...prev, t])}
        onRemove={(i) =>
          setInterests((prev) => prev.filter((_, idx) => idx !== i))
        }
        disabled={locked}
      />
      <FieldError errors={errors.interests} className="-mt-4" />

      <TagInput
        label="Hobbies"
        placeholder="hiking, reading, film photography"
        tags={hobbies}
        onAdd={(t) => setHobbies((prev) => [...prev, t])}
        onRemove={(i) =>
          setHobbies((prev) => prev.filter((_, idx) => idx !== i))
        }
        disabled={locked}
      />
      <FieldError errors={errors.hobbies} className="-mt-4" />

      <TagInput
        label="Dislikes"
        placeholder="scented candles, spicy food"
        tags={dislikes}
        onAdd={(t) => setDislikes((prev) => [...prev, t])}
        onRemove={(i) =>
          setDislikes((prev) => prev.filter((_, idx) => idx !== i))
        }
        disabled={locked}
      />
      <FieldError errors={errors.dislikes} className="-mt-4" />

      <div>
        <p id="budget-currency-label" className="mb-2 font-semibold">
          Budget Currency
        </p>
        <div
          role="group"
          aria-labelledby="budget-currency-label"
          className="flex flex-wrap gap-2"
        >
          {(Object.keys(CURRENCIES) as CurrencyCode[]).map((code) => (
            <button
              key={code}
              type="button"
              disabled={locked}
              onClick={() => setCurrency(code)}
              aria-pressed={currency === code}
              className={`min-h-11 rounded-lg border px-4 disabled:cursor-not-allowed disabled:opacity-60 ${
                currency === code
                  ? "border-accent bg-accent font-medium text-accent-ink"
                  : "border-line bg-field text-ink-2 hover:border-ink-3"
              }`}
            >
              {CURRENCIES[code].symbol} {code}
            </button>
          ))}
        </div>
      </div>

      <div>
        <label htmlFor="budget-min" className="mb-2 block font-semibold">
          Budget ({currency})
        </label>
        <div className="flex items-center gap-3">
          <input
            id="budget-min"
            name="budgetMin"
            type="number"
            placeholder="From"
            min={1}
            max={100000000}
            defaultValue={initialData?.budgetMin ?? ""}
            disabled={locked}
            className={FIELD}
          />
          <span className="text-ink-3">to</span>
          <input
            name="budgetMax"
            aria-label={`Maximum budget (${currency})`}
            type="number"
            placeholder="To"
            min={1}
            max={100000000}
            defaultValue={initialData?.budgetMax ?? ""}
            disabled={locked}
            className={FIELD}
          />
        </div>
        <FieldError errors={errors.budgetMin ?? errors.budgetMax} />
      </div>

      <div>
        <label htmlFor="friend-notes" className="mb-2 block font-semibold">
          Extra Notes
        </label>
        <textarea
          id="friend-notes"
          name="notes"
          rows={3}
          maxLength={500}
          placeholder="Just moved into a new flat, loves old cameras"
          defaultValue={initialData?.notes ?? ""}
          disabled={locked}
          aria-describedby="friend-notes-hint"
          className={FIELD}
        />
        <p id="friend-notes-hint" className="mt-2 text-sm text-ink-3">
          Notes are sent to Google&apos;s AI to write gift ideas. Don&apos;t
          include sensitive details such as health, address or contact info.
        </p>
        <FieldError errors={errors.notes} />
      </div>

      <div>
        <label htmlFor="link-deadline" className="mb-2 block font-semibold">
          Link Deadline{" "}
          <span className="font-normal text-ink-3">(optional)</span>
        </label>
        <input
          id="link-deadline"
          type="date"
          value={validUntil}
          onChange={(e) => setValidUntil(e.target.value)}
          // An edit may keep a deadline that has passed
          min={isEditMode ? undefined : new Date().toISOString().split("T")[0]}
          className={FIELD}
        />
        <p className="mt-2 text-sm text-ink-3">
          Your friend can play until the end of this day. Pick one before you go
          shopping
        </p>
        <FieldError errors={errors.validUntil} />
      </div>

      <ThemePicker value={theme} onChange={setTheme} />

      <Button type="submit" disabled={isPending} className="min-h-14 w-full">
        {isPending
          ? "Saving"
          : isEditMode
            ? locked
              ? "Save"
              : "Save & regenerate gifts"
            : "Fill the machine"}
      </Button>

      {isEditMode && (
        <Button
          variant="quiet"
          onClick={() => router.push(`/friends/${friendId}`)}
          className="w-full"
        >
          Cancel
        </Button>
      )}
    </form>
  );
}
