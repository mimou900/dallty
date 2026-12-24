import { createFileRoute, Link } from "@tanstack/react-router";

import { SimplePage } from "@/components/shared/simple-page";
import { Button } from "@/components/ui/button";
import { SignInFlow } from "@/features/auth/components/sign-in-flow";
import { useTranslation } from "@/lib/i18n/hooks";

type LoginSearch = {
  next?: string;
  email?: string;
  /** Start on the password screen. */
  password?: true;
};

export const Route = createFileRoute("/business/login")({
  validateSearch: (s: Record<string, unknown>): LoginSearch => ({
    next: typeof s.next === "string" ? s.next : undefined,
    email: typeof s.email === "string" ? s.email.trim().slice(0, 255) : undefined,
    password: s.password === true ? true : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Dallty Business: sign in" },
      { name: "description", content: "For salon owners and the people who work in a salon." },
      { property: "og:title", content: "Dallty Business: sign in" },
      {
        property: "og:description",
        content: "For salon owners and the people who work in a salon.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: BusinessLoginPage,
});

/** The door for owners and professionals. It always leads to the salon side: an account without
 *  a salon is asked there whether to open one or to join one. */
function BusinessLoginPage() {
  const { next, email, password } = Route.useSearch();
  const { t } = useTranslation("desk");
  return (
    <SimplePage prop="shop" business>
      <SignInFlow
        area="business"
        title={t("login_title")}
        next={next}
        email={email}
        withPassword={password}
      >
        <nav aria-label={t("login_new")} className="mt-2 grid grid-cols-2 gap-2">
          <Button variant="secondary" className="h-auto min-h-12 whitespace-normal px-2" asChild>
            <Link to="/business/signup">{t("new_create")}</Link>
          </Button>
          <Button variant="secondary" className="h-auto min-h-12 whitespace-normal px-2" asChild>
            <Link to="/staff/signup">{t("login_join")}</Link>
          </Button>
        </nav>
      </SignInFlow>
    </SimplePage>
  );
}
