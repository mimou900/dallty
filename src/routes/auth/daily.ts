import { createFileRoute } from "@tanstack/react-router";

/** In constant time, so the secret cannot be guessed letter by letter. */
async function isVercel(request: Request, secret: string) {
  const { createHash, timingSafeEqual } = await import("node:crypto");
  const hash = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(
    hash(request.headers.get("authorization") ?? ""),
    hash(`Bearer ${secret}`),
  );
}

/**
 * Called once a day by Vercel (see `crons` in vite.config.ts). Every job can run any number of
 * times without doing anything twice and tells nothing back, so without `CRON_SECRET` someone else
 * calling it only makes the same work happen a little sooner.
 */
export const Route = createFileRoute("/auth/daily")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const secret = process.env["CRON_SECRET"];
        if (secret && !(await isVercel(request, secret)))
          return new Response("no", { status: 401 });
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { assertRateLimit } = await import("@/lib/server/rate-limit.server");
        const { runDailyJobs } = await import("@/features/platform/server/daily.server");
        try {
          await assertRateLimit(supabaseAdmin, "daily", 4, 60);
        } catch {
          return new Response("later", { status: 429 });
        }
        await runDailyJobs(supabaseAdmin);
        return new Response("ok");
      },
    },
  },
});
