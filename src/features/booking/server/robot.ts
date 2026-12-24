const PROGRAMS =
  /bot\b|crawl|spider|headless|phantom|selenium|puppeteer|playwright|python|curl|wget|scrapy|httpx?client|okhttp|axios|node-fetch|undici|go-http|java\/|libwww|postman|insomnia/i;

/** True for a program that says what it is, or a request that no page of ours sent. */
export function isRobot(headers: Headers): boolean {
  const agent = headers.get("user-agent") ?? "";
  if (agent.length < 20 || PROGRAMS.test(agent)) return true;
  // Browsers always say where a request comes from; ours come from our own pages.
  const from = headers.get("sec-fetch-site");
  return from !== null && from !== "same-origin";
}
