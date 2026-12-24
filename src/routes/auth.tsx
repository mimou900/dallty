import { createFileRoute, Link } from "@tanstack/react-router";
import { Store } from "@/components/icons";

import { SimplePage } from "@/components/shared/simple-page";
import { SignInFlow } from "@/features/auth/components/sign-in-flow";
import { useTranslation } from "@/lib/i18n/hooks";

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
  head: () => ({
    meta: [
      { title: "Sign in to Dallty" },
      {
        name: "description",
        content:
          "Continue with your phone, email, Google or Apple account to book with Dallty in seconds.",
      },
      { property: "og:title", content: "Sign in to Dallty" },
      { property: "og:description", content: "Book salons, barbers, nails and spa in seconds." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AuthPage,
});

/** The clients' door. Salons have their own: /business/login. */
function AuthPage() {
  const { next, email } = Route.useSearch();
  const { t } = useTranslation("auth");
  return (
    <SimplePage prop="key">
      <SignInFlow area="client" title={t("signin_title")} next={next} email={email}>
        <Link
          to="/business/login"
          className="press mt-6 flex min-h-14 items-center justify-center gap-3 rounded-2xl bg-secondary px-4 py-2 text-center font-semibold"
        >
          <Store aria-hidden className="size-5 shrink-0" />
          {t("for_salons")}
        </Link>
      </SignInFlow>
    </SimplePage>
  );
}
