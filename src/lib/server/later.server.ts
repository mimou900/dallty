type Context = { waitUntil?: (work: Promise<unknown>) => void };

/**
 * Work nobody has to wait for, an email for example. The host is told to stay up until it is
 * done, and the answer leaves at once. Where there is no such host, it is simply waited for.
 */
export async function later(work: Promise<unknown>): Promise<void> {
  const safe = work.catch((error: unknown) => console.error("[later]", error));
  const holder = (globalThis as Record<symbol, { get?: () => Context | undefined } | undefined>)[
    Symbol.for("@vercel/request-context")
  ];
  const context = holder?.get?.();
  if (context?.waitUntil) context.waitUntil(safe);
  else await safe;
}
