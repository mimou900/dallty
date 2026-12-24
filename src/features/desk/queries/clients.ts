import { queryOptions } from "@tanstack/react-query";

import {
  listBusinessCustomers,
  listClientVisits,
} from "@/features/business/api/business-crm.functions";

export type SalonClient = Awaited<ReturnType<typeof listBusinessCustomers>>[number];

/** The salon's clients. The list and the "add an appointment" form read the same copy. */
export const salonClientsQuery = (businessId: string | null) =>
  queryOptions({
    queryKey: ["business-customers", businessId],
    enabled: Boolean(businessId),
    staleTime: 60_000,
    queryFn: () => listBusinessCustomers({ data: { businessId: businessId! } }),
  });

export const clientVisitsQuery = (businessId: string | null, client: SalonClient) =>
  queryOptions({
    queryKey: ["business-customers", businessId, client.id],
    enabled: Boolean(businessId),
    queryFn: () =>
      listClientVisits({
        data: {
          businessId: businessId!,
          client: client.isGuest ? { phone: client.id } : { id: client.id },
        },
      }),
  });
