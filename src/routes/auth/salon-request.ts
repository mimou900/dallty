import { createFileRoute } from "@tanstack/react-router";

const STATE: Record<string, string> = {
  pending: "Waiting for your answer",
  confirmed: "Confirmed",
  cancelled: "Cancelled",
};

/** For the Dallty team, from the email about a request: call the salon, then say yes or no. */
async function handle(request: Request) {
  const { safe, serveTeamPage, teamPage } = await import("@/features/platform/server/team.server");
  return serveTeamPage("salon-request", request, async (id, form) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { answerRequest, readRequest, whenOf } =
      await import("@/features/booking/server/salon-request.server");
    const { formatMoney } = await import("@/lib/countries");

    const answer = form?.get("answer");
    const notice =
      answer === "yes" || answer === "no"
        ? await answerRequest(supabaseAdmin, id, answer === "yes").then(
            ({ told }) =>
              told
                ? "Done. The client got an email."
                : "Done, but no email reached the client. Call them.",
            (error: Error) => {
              if (error.message === "REQUEST_CLOSED") return "This request was already answered.";
              throw error;
            },
          )
        : "";

    const r = await readRequest(supabaseAdmin, id);
    const money = (amount: number) => formatMoney(amount, r.currency, "en");
    const when = whenOf(r);
    const refund = r.status !== "confirmed" && r.status !== "pending" && r.paid > 0;
    return teamPage({
      title: r.salon,
      notices: [notice, refund ? `Send ${money(r.paid)} back to the client in ${r.paidWith}.` : ""],
      rows: [
        ["Status", STATE[r.status] ?? r.status],
        ["Service", [r.service, r.person].filter(Boolean).join(", ")],
        ["When", `${when.date}, ${when.time}`],
        ["Price", r.price ? money(r.price) : "Not known"],
        ["Paid online", r.paid ? `${money(r.paid)} with ${r.paidWith}` : "Nothing"],
        ["Client", r.client],
        ["Phone", r.clientPhone],
        ["Email", r.clientEmail],
        ["Reference", r.reference],
      ],
      html:
        r.status === "pending" && !r.joined
          ? `${r.salonPhone ? `<a class="b" href="tel:${safe(r.salonPhone)}">Call the salon: ${safe(r.salonPhone)}</a>` : ""}
<form method="post"><button class="b" name="answer" value="no">Salon says no</button><button class="b y" name="answer" value="yes">Salon says yes</button></form>`
          : "",
    });
  });
}

export const Route = createFileRoute("/auth/salon-request")({
  server: {
    handlers: {
      GET: ({ request }) => handle(request),
      POST: ({ request }) => handle(request),
    },
  },
});
