import { describe, expect, it } from "vitest";

import { inCommune, provinceOfCity, provincesFor } from "./arab-cities";

describe("places", () => {
  it("knows the 57 communes of Algiers", () => {
    const algiers = provincesFor("DZ").find((p) => p.en === "Algiers");
    expect(algiers?.cities).toHaveLength(57);
  });

  it("finds the wilaya however the city is written", () => {
    for (const city of ["Alger", "Algiers", "Hydra", "Cheraga", "Chéraga", "الشراقة"])
      expect(provinceOfCity("DZ", city)).toBe("Algiers");
    expect(provinceOfCity("DZ", "Tipasa")).toBe("Tipasa");
    expect(provinceOfCity("DZ", "")).toBe("");
  });

  it("matches a salon by its area or its city", () => {
    expect(inCommune({ area: "Chéraga", city: "Alger" }, "Cheraga")).toBe(true);
    expect(inCommune({ area: null, city: "Kouba" }, "Kouba")).toBe(true);
    expect(inCommune({ area: "Hydra", city: "Alger" }, "Kouba")).toBe(false);
  });
});
