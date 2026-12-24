import { describe, expect, it } from "vitest";

import { keepInFrame, MAX_ZOOM, START_CROP, wholeZoom } from "./photo-crop";

const wide = { width: 2000, height: 1000 };

describe("cropping a photo", () => {
  it("lets a wide photo move sideways in a square, but never off it", () => {
    expect(keepInFrame(wide, 1, { ...START_CROP, x: 9, y: 9 })).toEqual({
      zoom: 1,
      x: 0.5,
      y: 0,
      turns: 0,
    });
  });

  it("zooms out until the whole photo is seen, and centres it", () => {
    expect(wholeZoom(wide, 1, 0)).toBe(0.5);
    expect(keepInFrame(wide, 1, { ...START_CROP, zoom: 0.1, x: 1, y: 1 })).toEqual({
      zoom: 0.5,
      x: 0,
      y: 0,
      turns: 0,
    });
  });

  it("follows the frame when the photo is turned", () => {
    // Two to one in a two to one frame fits exactly; on its side it needs a quarter of the size.
    expect(wholeZoom(wide, 2, 0)).toBe(1);
    expect(wholeZoom(wide, 2, 1)).toBe(0.25);
  });

  it("stops at the largest zoom", () => {
    expect(keepInFrame(wide, 1, { ...START_CROP, zoom: 99 }).zoom).toBe(MAX_ZOOM);
  });
});
