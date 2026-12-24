import { describe, expect, it } from "vitest";

import { serviceTypes, suggestServices } from "./service-names";

const fr = (list: { fr: string }[]) => list.map((s) => s.fr);

describe("service name suggestions", () => {
  it("offers a barber only what barbers do", () => {
    const types = serviceTypes({ categories: ["Barbershop"] }, []);
    const list = suggestServices("", types, []);
    expect(list[0].fr).toBe("Coupe homme");
    expect(list.every((s) => s.category === "barber")).toBe(true);
  });

  it("mixes the types of a beauty salon", () => {
    const types = serviceTypes({ business_type: "Beauty salon" }, []);
    expect(new Set(suggestServices("", types, []).map((s) => s.category)).size).toBeGreaterThan(3);
  });

  it("follows what is typed, in any language and without accents", () => {
    expect(fr(suggestServices("deg", ["barber"], []))).toEqual(["Dégradé"]);
    expect(fr(suggestServices("مكياج", ["hair"], []))).not.toContain("Coupe femme");
    expect(suggestServices("bridal", ["hair"], [])[0].category).toBe("hair");
    expect(suggestServices("bridal", ["makeup"], [])[0].category).toBe("makeup");
    expect(suggestServices("coupe", ["hair"], [])[0].fr).toBe("Coupe femme");
  });

  it("never offers a service the salon already has, or the one just written", () => {
    expect(fr(suggestServices("", ["barber"], [{ name: "coupe homme" }]))).not.toContain(
      "Coupe homme",
    );
    expect(suggestServices("Balayage", ["hair"], [])).toEqual([]);
    expect(suggestServices("zzz", ["hair"], [])).toEqual([]);
  });
});
