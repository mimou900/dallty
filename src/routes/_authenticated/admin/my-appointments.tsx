import { createFileRoute } from "@tanstack/react-router";

import { DeskHome } from "@/components/desk/desk-home";

export const Route = createFileRoute("/_authenticated/admin/my-appointments")({
  head: () => ({ meta: [{ title: "Today — Dallty" }] }),
  component: DeskHome,
});
