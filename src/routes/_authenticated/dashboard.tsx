import { createFileRoute, redirect } from "@tanstack/react-router";

/** The old owner page. Everything it showed now lives in /admin; keep old links working. */
export const Route = createFileRoute("/_authenticated/dashboard")({
  beforeLoad: () => {
    throw redirect({ to: "/admin", replace: true });
  },
  component: () => null,
});
