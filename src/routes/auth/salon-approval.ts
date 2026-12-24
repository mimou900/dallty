import { createFileRoute } from "@tanstack/react-router";

const STATE: Record<string, string> = {
  draft: "Not sent yet",
  pending_review: "Waiting for your answer",
  approved: "Shown to clients",
  rejected: "Refused",
  hidden: "Hidden",
};

/** For the Dallty team, from the email about a new salon: look at it, then show it or not. */
async function handle(request: Request) {
  const { safe, serveTeamPage, teamPage } = await import("@/features/platform/server/team.server");
  return serveTeamPage("salon-approval", request, async (id, form) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { answerSalon, readSalon } =
      await import("@/features/platform/server/salon-approval.server");

    const { clientIpFromHeaders } = await import("@/lib/server/rate-limit.server");

    const answer = form?.get("answer");
    const note = String(form?.get("note") ?? "")
      .trim()
      .slice(0, 500);
    let notice = "";
    if (answer === "no" && !note) notice = "Write what the salon has to correct.";
    else if (answer === "yes" || answer === "no") {
      notice = (await answerSalon(
        supabaseAdmin,
        id,
        answer === "yes",
        note,
        clientIpFromHeaders(request.headers),
      ))
        ? "Done. The salon got an email."
        : "This salon was already answered.";
    }

    const salon = await readSalon(supabaseAdmin, id);
    const photo = salon.cover_url ?? salon.logo_url;
    const map =
      salon.latitude != null && salon.longitude != null
        ? `https://www.google.com/maps/search/?api=1&query=${salon.latitude},${salon.longitude}`
        : null;
    const links = [
      salon.phone && ([`tel:${salon.phone}`, `Call: ${salon.phone}`] as const),
      map && ([map, "See the place on the map"] as const),
      salon.marketplace_status === "approved" &&
        ([`/business/${salon.slug}`, "Open its page"] as const),
    ].filter((link) => !!link);
    return teamPage({
      title: salon.name,
      notices: [notice],
      rows: [
        ["Status", STATE[salon.marketplace_status] ?? salon.marketplace_status],
        ["Type", salon.categories?.join(", ")],
        ["Address", [salon.address, salon.area, salon.city].filter(Boolean).join(", ")],
        ["Email", salon.business_email],
        ["Instagram", salon.instagram_url],
        ["Website", salon.website_url],
        ["Services", String(salon.services)],
        ["Team", String(salon.team)],
        ["About", salon.description],
      ],
      html: `${photo ? `<img src="${safe(photo)}" alt="">` : ""}${links
        .map(([url, label]) => `<p><a class="b" href="${safe(url)}">${safe(label)}</a></p>`)
        .join("")}${
        salon.marketplace_status === "pending_review"
          ? `<form method="post"><textarea name="note" rows="3" maxlength="500" placeholder="If no: what should it correct?"></textarea><button class="b" name="answer" value="no">Not yet</button><button class="b y" name="answer" value="yes">Show it to clients</button></form>`
          : ""
      }`,
    });
  });
}

export const Route = createFileRoute("/auth/salon-approval")({
  server: {
    handlers: {
      GET: ({ request }) => handle(request),
      POST: ({ request }) => handle(request),
    },
  },
});
