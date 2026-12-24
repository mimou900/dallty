import { expect, it } from "vitest";

import { slidesOf, startOf } from "./photo-slides";

const photo = (id: string, before?: string) => ({ id, src: `${id}.webp`, caption: null, before });

it("opens on the tapped photo, with before and after as two photos", () => {
  const slides = slidesOf([photo("a"), photo("b", "b0.webp"), photo("c")]);
  expect(slides.map((s) => s.src)).toEqual(["a.webp", "b0.webp", "b.webp", "c.webp"]);
  expect(startOf(slides, "a")).toBe(0);
  expect(startOf(slides, "b")).toBe(1);
  expect(startOf(slides, "c")).toBe(3);
  expect(startOf(slides, "gone")).toBe(0);
});

it("runs the other way in Arabic", () => {
  const slides = slidesOf([photo("a"), photo("b", "b0.webp")], true);
  expect(slides.map((s) => s.src)).toEqual(["b.webp", "b0.webp", "a.webp"]);
  expect(startOf(slides, "b")).toBe(1);
});
