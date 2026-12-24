import { describe, expect, it } from "vitest";

import { isThrowawayDomain } from "./lasting-email.server";

describe("throwaway email addresses", () => {
  it.each(["gmail.com", "outlook.fr", "privaterelay.appleid.com", "univ-alger.dz", "dallty.com"])(
    "lets %s in",
    (domain) => expect(isThrowawayDomain(domain)).toBe(false),
  );

  it.each(["0-mail.com", "box.0-mail.com", "Box.0-MAIL.com"])("knows %s", (domain) =>
    expect(isThrowawayDomain(domain)).toBe(true),
  );
});
