import { createFileRoute, redirect } from "@tanstack/react-router";

// /login has been merged into /auth (one canonical sign-in/sign-up route).
// Kept as a redirect so old bookmarks/links keep working.
export const Route = createFileRoute("/login")({
  validateSearch: (s: Record<string, unknown>): { next?: string } => ({
    next: typeof s.next === "string" ? s.next : undefined,
  }),
  beforeLoad: ({ search }) => {
    throw redirect({ to: "/auth", search });
  },
});
