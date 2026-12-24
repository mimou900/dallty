import { describe, expect, it } from "vitest";

import { inCommune, provinceOfCity, provincesFor } from "./arab-cities";

describe("places", () => {
  it("knows the 57 communes of Algiers", () => {
    const algiers = provincesFor("DZ").find((p) => p.en === "Algiers");
    expect(algiers?.cities).toHaveLength(57);
  });

  it("has the 69 wilayas and 1,541 communes of the 2026 law", () => {
    const wilayas = provincesFor("DZ");
    expect(wilayas).toHaveLength(69);
    expect(wilayas.flatMap((w) => w.cities)).toHaveLength(1541);
    for (const w of wilayas) {
      expect(new Set(w.cities.map((c) => c.en)).size, w.en).toBe(w.cities.length);
      for (const c of [w, ...w.cities]) {
        expect(c.en).toMatch(/^[A-ZÀ-Ý][\p{L}' ]+$/u);
        expect(c.ar).toMatch(/^[\u0621-\u064a ]+$/);
      }
    }
  });

  it("finds the wilaya however the city is written", () => {
    for (const city of ["Alger", "Algiers", "Hydra", "Cheraga", "Chéraga", "الشراقة"])
      expect(provinceOfCity("DZ", city)).toBe("Algiers");
    expect(provinceOfCity("DZ", "Tipasa")).toBe("Tipaza");
    expect(provinceOfCity("DZ", "Bou Saada")).toBe("Bou Saâda");
    expect(provinceOfCity("DZ", "")).toBe("");
  });

  it("matches a salon by its area or its city", () => {
    expect(inCommune({ area: "Chéraga", city: "Alger" }, "Cheraga")).toBe(true);
    expect(inCommune({ area: null, city: "Kouba" }, "Kouba")).toBe(true);
    expect(inCommune({ area: "Hydra", city: "Alger" }, "Kouba")).toBe(false);
  });
});
