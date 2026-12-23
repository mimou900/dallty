import { describe, expect, it } from "vitest";

import { googleUrl, readGoogleAnswer } from "./google";

describe("googleUrl", () => {
  it("asks for a signed token and comes back to this site", () => {
    const url = new URL(
      googleUrl({ origin: "https://www.dallty.com", lang: "ar", nonce: "n", state: "s" }),
    );
    expect(url.origin).toBe("https://accounts.google.com");
    expect(url.searchParams.get("response_type")).toBe("id_token");
    expect(url.searchParams.get("redirect_uri")).toBe("https://www.dallty.com/google-signin.html");
    expect(url.searchParams.get("nonce")).toBe("n");
    expect(url.searchParams.get("state")).toBe("s");
  });
});

describe("readGoogleAnswer", () => {
  it("reads the token of this attempt", () => {
    expect(readGoogleAnswer("state=s&id_token=abc", "s")).toEqual({ token: "abc", error: null });
  });

  it("reads a refusal", () => {
    expect(readGoogleAnswer("error=access_denied&state=s", "s")).toEqual({
      token: null,
      error: "access_denied",
    });
  });

  it("ignores an answer from another attempt", () => {
    expect(readGoogleAnswer("state=other&id_token=abc", "s")).toBeNull();
    expect(readGoogleAnswer("id_token=abc", "s")).toBeNull();
    expect(readGoogleAnswer({ state: "s" }, "s")).toBeNull();
  });
});
