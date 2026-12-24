import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

import { chooseAccount, isChosenAccount } from "./chosen-account";
import { landingInArea, signInPageFor } from "./post-login";

describe("signInPageFor", () => {
  it("sends salon addresses to the salon sign-in and everything else to the clients'", () => {
    expect(signInPageFor("/admin")).toBe("/business/login");
    expect(signInPageFor("/admin/services?x=1")).toBe("/business/login");
    expect(signInPageFor("/administrator")).toBe("/auth");
    expect(signInPageFor("/profile")).toBe("/auth");
    expect(signInPageFor(undefined)).toBe("/auth");
  });
});

describe("landingInArea", () => {
  it("keeps whoever signs in as a client on the clients' side", async () => {
    expect(await landingInArea("client", "someone")).toBe("/bookings");
  });
});

describe("chosen account", () => {
  it("remembers only the account that was picked", () => {
    expect(isChosenAccount("a")).toBe(false);
    chooseAccount("a");
    expect(isChosenAccount("a")).toBe(true);
    expect(isChosenAccount("b")).toBe(false);
  });
});
