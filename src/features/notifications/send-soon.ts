import { sendWaitingEmails } from "@/features/notifications/api/notification.functions";

/** After something the other side has to hear about. Nobody waits for it, and what is missed
 * leaves with the daily run. */
export function sendSoon(): void {
  void sendWaitingEmails().catch(() => {});
}
