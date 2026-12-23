import { describe, expect, it } from "vitest";

import { slugify, validateSlugFormat } from "./slug";

describe("slugify", () => {
  it("drops accents and punctuation", () => {
    expect(slugify("Arèmys Évasion & Spa!")).toEqual({ value: "aremys-evasion-spa", usable: true });
  });
  it("does not guess a Latin spelling for an Arabic name", () => {
    expect(slugify("صالون الجمال").usable).toBe(false);
  });
});

describe("validateSlugFormat", () => {
  it.each([
    ["ab", "too_short"],
    ["a".repeat(61), "too_long"],
    ["Amina", "invalid_characters"],
    ["a--b", "consecutive_hyphens"],
    ["-amina", "leading_or_trailing_hyphen"],
  ])("%s -> %s", (slug, error) => {
    expect(validateSlugFormat(slug)).toEqual({ valid: false, error });
  });
  it("accepts a normal one", () => {
    expect(validateSlugFormat("hm-spa-2")).toEqual({ valid: true });
  });
});
