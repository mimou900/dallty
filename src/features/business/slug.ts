/**
 * Turns a name into a URL slug. Latin names slugify directly; non-Latin
 * names (e.g. Arabic-only) are deliberately NOT transliterated -- there is
 * no universally correct transliteration, so `usable: false` signals the
 * caller to fall back to a random identifier instead of guessing.
 */
export function slugify(name: string): { value: string; usable: boolean } {
  const stripped = name.normalize("NFC").normalize("NFD").replace(/[̀-ͯ]/g, "").normalize("NFC");
  const slug = stripped
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return { value: slug, usable: slug.length >= 3 && slug.length <= 60 && /[a-z]/.test(slug) };
}

export type SlugValidationError =
  | "too_short"
  | "too_long"
  | "invalid_characters"
  | "consecutive_hyphens"
  | "leading_or_trailing_hyphen";

/** Format rules only -- does not check reservation or uniqueness. */
export function validateSlugFormat(slug: string): { valid: boolean; error?: SlugValidationError } {
  if (slug.length < 3) return { valid: false, error: "too_short" };
  if (slug.length > 60) return { valid: false, error: "too_long" };
  if (!/^[a-z0-9-]+$/.test(slug)) return { valid: false, error: "invalid_characters" };
  if (slug.includes("--")) return { valid: false, error: "consecutive_hyphens" };
  if (slug.startsWith("-") || slug.endsWith("-")) {
    return { valid: false, error: "leading_or_trailing_hyphen" };
  }
  return { valid: true };
}
