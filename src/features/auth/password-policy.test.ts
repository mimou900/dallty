import { describe, expect, it } from "vitest";

import { passwordStrength, policyForRoles, validatePassword } from "./password-policy";

describe("password policy", () => {
  it("asks more of people who run a salon", () => {
    expect(policyForRoles(["client"])).toBe("client");
    expect(policyForRoles(null)).toBe("client");
    expect(policyForRoles(["client", "business_owner"])).toBe("privileged");
    expect(validatePassword("jasmin2468", "client").valid).toBe(true);
    expect(validatePassword("jasmin2468", "privileged").valid).toBe(false);
  });

  it("refuses short, common and over-long passwords", () => {
    expect(validatePassword("ab1", "client").valid).toBe(false);
    expect(validatePassword("Password123", "client").valid).toBe(false);
    expect(validatePassword("a1" + "x".repeat(71), "client").valid).toBe(false);
    expect(passwordStrength("password123", "client")).toBe("weak");
  });
});
