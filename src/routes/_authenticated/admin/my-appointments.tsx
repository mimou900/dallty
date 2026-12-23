import { createFileRoute } from "@tanstack/react-router";

import { DayBoard } from "@/features/desk/components/day-board";

export const Route = createFileRoute("/_authenticated/admin/my-appointments")({
  head: () => ({ meta: [{ title: "Dallty Business" }] }),
  component: () => <DayBoard />,
});
