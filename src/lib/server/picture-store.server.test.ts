import { describe, expect, it } from "vitest";
import { signedAddress } from "./picture-store.server";

describe("the signature of an address", () => {
  // The worked example of Amazon's own documentation for signed S3 addresses.
  it("is the one of the official example", () => {
    const address = signedAddress({
      key: { id: "AKIAIOSFODNN7EXAMPLE", secret: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY" },
      method: "GET",
      url: new URL("https://examplebucket.s3.amazonaws.com/test.txt"),
      seconds: 86400,
      region: "us-east-1",
      now: new Date("2013-05-24T00:00:00Z"),
    });
    expect(new URL(address).searchParams.get("X-Amz-Signature")).toBe(
      "aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404",
    );
  });
});
