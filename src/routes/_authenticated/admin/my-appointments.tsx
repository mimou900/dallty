import { createFileRoute } from "@tanstack/react-router";

import { DayBoard } from "@/components/admin/day-board";

export const Route = createFileRoute("/_authenticated/admin/my-appointments")({
  head: () => ({ meta: [{ title: "Dallty Business" }] }),
  component: () => <DayBoard />,
});
