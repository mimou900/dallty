import { createFileRoute } from "@tanstack/react-router";

const money = (amount: number | string) => `${Number(amount).toLocaleString("en")} DA`;

/** For the Dallty team, from the weekly email: who gets how much, and the page that pays them. */
async function handle(request: Request) {
  const { safe, serveTeamPage, teamPage } = await import("@/features/platform/server/team.server");
  return serveTeamPage("weekly-payouts", request, async (id, form) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { cancelRun, cardPaymentsCsv, checkRun, readRun, weeklyRun } =
      await import("@/features/payments/server/payout-runs.server");

    const answer = form?.get("answer");
    if (answer === "books") {
      return new Response(`\uFEFF${await cardPaymentsCsv(supabaseAdmin)}`, {
        headers: {
          "content-type": "text/csv; charset=utf-8",
          "content-disposition": 'attachment; filename="dallty-card-payments.csv"',
          "cache-control": "no-store",
        },
      });
    }
    let run = await readRun(supabaseAdmin, id);
    let notice = "";
    if (answer === "check") {
      notice = (await checkRun(supabaseAdmin, run))
        ? "Paid. Every salon got an email."
        : "Not paid yet. It can take a minute after paying.";
    } else if (answer === "cancel") {
      notice = (await cancelRun(supabaseAdmin, run))
        ? "Cancelled. The money is back on their balances and comes with the next payment."
        : "It was already paid or cancelled.";
    } else if (answer === "page") {
      await weeklyRun(supabaseAdmin);
    }
    if (answer) run = await readRun(supabaseAdmin, id);

    const waiting = run.status === "waiting";
    // In a run that goes on, only a salon whose account was refused is cancelled.
    const refused = run.salon_payouts.filter(
      (p) => run.status !== "cancelled" && p.status === "cancelled",
    );
    return teamPage({
      title: waiting ? `Send ${money(run.total)} to your salons` : `Payment ${run.status}`,
      notices: [
        notice,
        refused.length
          ? `Bank account refused: ${refused.map((p) => p.businesses?.name).join(", ")}. Ask them to check it in their Money page.`
          : "",
      ],
      rows: [
        ...run.salon_payouts
          .filter((p) => !refused.includes(p))
          .map((p) => [p.businesses?.name ?? "Salon", money(p.amount)] as const),
        ["Total", money(run.total)] as const,
      ],
      html: `${
        waiting && run.checkout_url
          ? `<p><a class="b y" href="${safe(run.checkout_url)}" target="_blank" rel="noreferrer">Pay all of them by card</a></p><form method="post"><button class="b" name="answer" value="cancel">Cancel</button><button class="b" name="answer" value="check">I paid</button></form>`
          : waiting
            ? `<form method="post" style="grid-template-columns:1fr"><button class="b y" name="answer" value="page">Make the payment page again</button></form>`
            : ""
      }<form method="post" style="grid-template-columns:1fr"><button class="b" name="answer" value="books">Card payments for the accountant (Excel)</button></form>`,
    });
  });
}

export const Route = createFileRoute("/auth/weekly-payouts")({
  server: {
    handlers: {
      GET: ({ request }) => handle(request),
      POST: ({ request }) => handle(request),
    },
  },
});
