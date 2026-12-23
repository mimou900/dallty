import { sendEmail } from "@/features/notifications/email-templates/send-email";
import type { Lang } from "@/lib/i18n";

/**
 * Emails the business owner about a status change. Never throws — a failed
 * notification must not fail the underlying admin action.
 */
export async function notifyBusinessStatus(params: {
  to: string | null | undefined;
  lang: Lang;
  businessName: string;
  status: "pending" | "approved" | "rejected" | "suspended";
  note?: string;
  businessId: string;
}) {
  if (!params.to) return;
  try {
    await sendEmail(
      params.to,
      {
        key: `business_${params.status}`,
        lang: params.lang,
        vars: { business: params.businessName },
        quote: params.note,
        ctaUrl: "/admin",
      },
      `business-status-${params.businessId}-${params.status}-${Date.now()}`,
    );
  } catch (error) {
    console.error("[business-status-email] send failed", error);
  }
}
