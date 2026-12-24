// The four cabinets a giver can choose from. Their colors live in
// app/globals.css under [data-cabinet="<name>"].
export const THEMES = {
  classic: { label: "Classic arcade", hint: "Red and yellow" },
  soft: { label: "Soft and elegant", hint: "Rose and cream" },
  cute: { label: "Cute and playful", hint: "Pink and mint" },
  bold: { label: "Bold and cool", hint: "Blue, lights off" },
} as const;

export type ThemeKey = keyof typeof THEMES;

export function toThemeKey(value: string | null | undefined): ThemeKey {
  return value && Object.hasOwn(THEMES, value) ? (value as ThemeKey) : "bold";
}
