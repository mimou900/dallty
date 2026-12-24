import { describe, expect, it } from "vitest";

import { isRobot } from "./robot";

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1";
const asks = (agent: string, from?: string) =>
  isRobot(new Headers({ "user-agent": agent, ...(from && { "sec-fetch-site": from }) }));

describe("robots", () => {
  it("lets a phone book, also an old one that says less", () => {
    expect(asks(IPHONE, "same-origin")).toBe(false);
    expect(asks(IPHONE)).toBe(false);
  });

  it.each(["curl/8.9.1", "python-requests/2.32", "", IPHONE.replace("Version", "HeadlessChrome")])(
    "refuses %s",
    (agent) => expect(asks(agent, "same-origin")).toBe(true),
  );

  it("refuses a request sent from another site", () => {
    expect(asks(IPHONE, "cross-site")).toBe(true);
  });
});
