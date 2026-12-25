import { describe, expect, it } from "vitest";

import { centreOf, closestWilayas, inAlgeria, wilayaNumber, wilayaOf } from "./wilaya-places";

const at = (lat: number, lng: number) => wilayaOf(closestWilayas({ lat, lng })[0]).en;

describe("wilayas on the ground", () => {
  it("has a chief town for each of the 69, in the official order", () => {
    for (let n = 1; n <= 69; n++) {
      expect(inAlgeria(centreOf(n)), wilayaOf(n).en).toBe(true);
      expect(closestWilayas(centreOf(n))[0]).toBe(n);
    }
    expect([16, 25, 31, 47, 68].map((n) => wilayaOf(n).en)).toEqual([
      "Algiers",
      "Constantine",
      "Oran",
      "Ghardaïa",
      "Bou Saâda",
    ]);
  });
  it("finds the wilaya of a town near its edge", () => {
    expect(at(36.74, 3.34)).toBe("Algiers"); // Réghaïa
    expect(at(36.71, 2.84)).toBe("Algiers"); // Zéralda
    expect(at(36.263, 6.694)).toBe("Constantine"); // El Khroub
    expect(at(36.25, 6.57)).toBe("Constantine"); // Aïn Smara
    expect(at(35.85, -0.32)).toBe("Oran"); // Arzew
  });
  it("offers Constantine to someone wrongly placed in Skikda", () => {
    expect(closestWilayas(centreOf(21)).slice(1, 4)).toContain(25);
  });
  it("reads a wilaya or a town", () => {
    expect(wilayaNumber("Alger")).toBe(16);
    expect(wilayaNumber("El Khroub")).toBe(25);
    expect(wilayaNumber("Paris")).toBeNull();
    expect(wilayaNumber("")).toBeNull();
  });
});
