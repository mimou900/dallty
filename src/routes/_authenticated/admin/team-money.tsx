import { createFileRoute } from "@tanstack/react-router";

import { ListState } from "@/features/desk/components/form-parts";
import { useActiveBusiness } from "@/features/desk/queries/businesses";
import { TeamMoney } from "@/features/payments/components/team-money";

export const Route = createFileRoute("/_authenticated/admin/team-money")({
  head: () => ({ meta: [{ title: "Dallty Business" }] }),
  component: TeamMoneyPage,
});

function TeamMoneyPage() {
  const { businessId, isLoading } = useActiveBusiness();
  if (!businessId)
    return <ListState query={{ isLoading, isError: true, refetch: () => {} }} empty="" />;
  return <TeamMoney businessId={businessId} />;
}
