import { createFileRoute } from "@tanstack/react-router";

import { SimplePage } from "@/components/shared/simple-page";
import { SignInFlow } from "@/features/auth/components/sign-in-flow";
import { useTranslation } from "@/lib/i18n/hooks";
import { pageHead } from "@/lib/page-head";

type AuthSearch = {
  next?: string;
  // Deep-link support for the post-booking "Log In" / "Create Account" prompts. "signup" now
  // only affects copy (the flow itself is identical either way — see "continue" below).
  mode?: "signin" | "signup";
  email?: string;
};

export const Route = createFileRoute("/auth")({
  validateSearch: (s: Record<string, unknown>): AuthSearch => ({
    next: typeof s.next === "string" ? s.next : undefined,
    mode: s.mode === "signin" || s.mode === "signup" ? s.mode : undefined,
    email: typeof s.email === "string" ? s.email.trim().slice(0, 255) : undefined,
  }),
  head: ({ match }) => pageHead(match, "auth"),
  component: AuthPage,
});

/** The clients' door. Salons have their own: /business/login. */
function AuthPage() {
  const { next, email } = Route.useSearch();
  const { t } = useTranslation("auth");
  return (
    <SimplePage prop="key">
      <SignInFlow area="client" title={t("signin_title")} next={next} email={email} />
    </SimplePage>
  );
}
