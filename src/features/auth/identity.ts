import { createMiddleware } from "@tanstack/react-start";

/**
 * Some actions need proof that it is really the owner: a new bank account, someone else's access,
 * the salon's address. The server refuses them with these words until a code was entered.
 */
export const IDENTITY_NEEDED = "Security verification required";

type Asker = (done: (ok: boolean) => void) => void;
let open: Asker | null = null;
let waiting: Promise<boolean> | null = null;

export function setIdentityHost(host: Asker | null) {
  open = host;
}

/** Opens "Confirm it's you". Several refused at once share one window. */
export function askIdentity(): Promise<boolean> {
  if (!open) return Promise.resolve(false);
  const host = open;
  waiting ??= new Promise<boolean>((resolve) => host(resolve)).finally(() => {
    waiting = null;
  });
  return waiting;
}

/** Sends the refused action again once the person has confirmed, so they never redo their work. */
export const confirmIdentityWhenAsked = createMiddleware({ type: "function" }).client(
  async ({ next }) =>
    next({
      fetch: async (input, init) => {
        const answer = await fetch(input, init);
        if (answer.ok) return answer;
        const text = await answer
          .clone()
          .text()
          .catch(() => "");
        if (!text.includes(IDENTITY_NEEDED) || !(await askIdentity())) return answer;
        return fetch(input, init);
      },
    }),
);
