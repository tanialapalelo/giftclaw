// The four machines a giver can choose from. Their colors live in
// app/globals.css under [data-cabinet="<name>"].
export const THEMES = {
  bold: { label: "Bold & Cool", hint: "Midnight and cyan" },
  soft: { label: "Soft & Elegant", hint: "Rose and gold" },
  cute: { label: "Cute & Playful", hint: "Candy pink and yellow" },
  classic: { label: "Classic Arcade", hint: "Blue sky, red buttons" },
} as const;

export type ThemeKey = keyof typeof THEMES;

export function toThemeKey(value: string | null | undefined): ThemeKey {
  return value && Object.hasOwn(THEMES, value) ? (value as ThemeKey) : "bold";
}
