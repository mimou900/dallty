import { describe, expect, it } from "vitest";

import { readKeyboard } from "./use-keyboard";

const phone = { tallest: 800, seen: 800, page: 800, typing: true, zoomed: false };

describe("readKeyboard", () => {
  it("knows an iPhone keyboard from an Android one", () => {
    expect(readKeyboard({ ...phone, seen: 480 }, "closed")).toBe("over");
    expect(readKeyboard({ ...phone, seen: 480, page: 480 }, "closed")).toBe("above");
  });

  it("is not fooled by the address bar, a smaller window or zooming", () => {
    expect(readKeyboard({ ...phone, seen: 710 }, "closed")).toBe("closed");
    expect(readKeyboard({ ...phone, seen: 480, page: 480, typing: false }, "closed")).toBe(
      "closed",
    );
    expect(readKeyboard({ ...phone, seen: 300, zoomed: true }, "closed")).toBe("closed");
  });

  it("stays open until the keyboard is really gone", () => {
    expect(readKeyboard({ ...phone, seen: 480, typing: false }, "over")).toBe("over");
    expect(readKeyboard({ ...phone, typing: false }, "over")).toBe("closed");
  });
});
