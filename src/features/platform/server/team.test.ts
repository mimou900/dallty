import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { assertTeamKey, safe, serveTeamPage, teamKey, teamPage } from "./team.server";

const ID = "00000001-1111-4111-8111-111111111111";
const SOON = Math.floor(Date.now() / 1000) + 60;
const open = (query: string) => {
  const show = vi.fn(async () => teamPage({ title: "Shown" }));
  const url = `https://www.dallty.com/auth/salon-request?${query}`;
  return serveTeamPage("salon-request", new Request(url), show).then((page) => ({
    status: page.status,
    show,
  }));
};

beforeEach(() => void vi.stubEnv("SUPABASE_SECRET_KEY", "a secret"));
afterEach(() => void vi.unstubAllEnvs());

it("knows only its own key", () => {
  expect(() => assertTeamKey("a", ID, SOON, teamKey("a", ID, SOON))).not.toThrow();
  expect(() => assertTeamKey("b", ID, SOON, teamKey("a", ID, SOON))).toThrow("TEAM_LINK_WRONG");
  expect(() => assertTeamKey("a", ID.replace("1", "2"), SOON, teamKey("a", ID, SOON))).toThrow();
  expect(() => assertTeamKey("a", ID, SOON, "short")).toThrow("TEAM_LINK_WRONG");
});

it("stops working after its last day, and nobody can move that day", () => {
  const past = SOON - 3600;
  expect(() => assertTeamKey("a", ID, past, teamKey("a", ID, past))).toThrow("TEAM_LINK_WRONG");
  expect(() => assertTeamKey("a", ID, SOON + 1, teamKey("a", ID, SOON))).toThrow();
  expect(() => assertTeamKey("a", ID, NaN, teamKey("a", ID, NaN))).toThrow("TEAM_LINK_WRONG");
});

it("shows nothing behind a wrong link", async () => {
  for (const query of ["", `id=${ID}`, `id=${ID}&key=${"x".repeat(43)}`, `id=1&key=1`]) {
    const { status, show } = await open(query);
    expect(status).toBe(404);
    expect(show).not.toHaveBeenCalled();
  }
});

it("makes no key without a secret", () => {
  vi.stubEnv("SUPABASE_SECRET_KEY", "");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
  expect(() => teamKey("a", ID, SOON)).toThrow("TEAM_LINK_OFF");
});

it("prints what people typed as text", () => {
  expect(safe(`<b onclick="x">'&`)).not.toMatch(/[<>"']/);
});
