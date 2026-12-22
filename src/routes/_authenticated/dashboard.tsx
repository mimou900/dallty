import { createFileRoute, redirect } from "@tanstack/react-router";

/** Old address of the business dashboard. */
export const Route = createFileRoute("/_authenticated/dashboard")({
  beforeLoad: () => {
    throw redirect({ to: "/admin" });
  },
});
