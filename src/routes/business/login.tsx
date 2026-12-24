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
        <section className="mt-6 space-y-2 border-t pt-6">
          <h2 className="mb-3 text-center text-h3">{t("login_new")}</h2>
          <Button variant="secondary" size="lg" className="w-full" asChild>
            <Link to="/business/signup">{t("new_create")}</Link>
          </Button>
          <Button variant="secondary" size="lg" className="w-full" asChild>
            <Link to="/staff/signup">{t("area_join")}</Link>
          </Button>
          <p className="pt-2 text-center">
            <Link
              to="/auth"
              className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4"
            >
              {t("login_client")}
            </Link>
          </p>
        </section>
      </SignInFlow>
    </SimplePage>
  );
}
