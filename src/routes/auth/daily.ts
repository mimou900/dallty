import { createFileRoute } from "@tanstack/react-router";

/**
 * Called once a day by Vercel (see `crons` in vite.config.ts). Every job can run any number of
 * times without doing anything twice, so someone else calling it changes nothing.
 */
export const Route = createFileRoute("/auth/daily")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const secret = process.env["CRON_SECRET"];
        if (secret && request.headers.get("authorization") !== `Bearer ${secret}`)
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
