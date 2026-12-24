import { useQuery } from "@tanstack/react-query";

import { onlinePaymentMethods } from "@/features/payments/api/online-payment.functions";
import type { OnlineMethod } from "@/features/payments/online-methods";
import type { NamespaceKeyMap } from "@/lib/i18n/keys.gen";

export type PayWith = OnlineMethod | "salon";

export const PAY_LABEL: Record<PayWith, NamespaceKeyMap["client"]> = {
  salon: "pay_at_salon",
  edahabia_cib: "pay_edahabia",
  card: "pay_card",
};

export function useOnlineMethods() {
  return useQuery({
    queryKey: ["online-payment-methods"],
    queryFn: () => onlinePaymentMethods(),
    staleTime: 5 * 60_000,
  });
}
