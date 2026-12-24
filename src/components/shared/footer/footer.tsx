import { Link } from "@tanstack/react-router";

import { LanguageSwitcher } from "@/components/shared/language-switcher";
import { Logo } from "@/components/shared/logo";
import { useLocale } from "@/lib/i18n";
import { useTranslation } from "@/lib/i18n/hooks";
import { NewsletterForm } from "./newsletter-form";

/** Only pages that exist are linked. Add a link when its page ships. */
export function Footer() {
  const { lang } = useLocale();
  const { t } = useTranslation("common");
  const groups = [
    {
      title: t("footer_customers_title"),
      links: [
        { to: "/search", label: t("footer_customers_find_salons") },
        { to: "/bookings", label: t("nav.bookings") },
        { to: "/favorites", label: t("nav.favorites") },
      ],
    },
    {
      title: t("footer_professionals_title"),
      links: [
        { to: "/business/signup", label: t("menu.list_business") },
        { to: "/business/login", label: t("menu.business_sign_in") },
        { to: "/staff/signup", label: t("menu.staff_sign_in") },
      ],
    },
    {
      title: t("footer_legal_title"),
      links: [
        { to: "/terms", label: t("footer_legal_terms") },
        { to: "/privacy", label: t("footer_legal_privacy") },
      ],
    },
  ] as const;

  return (
    <footer className="border-t bg-card pb-nav-safe lg:pb-0">
      <div className="mx-auto grid grid-cols-1 max-w-7xl gap-x-8 gap-y-10 px-4 py-12 sm:px-6 lg:grid-cols-[1.3fr_2fr_1.3fr]">
        <div>
          <Logo markClassName="size-9" />
          <p className="mt-4 max-w-xs text-pretty text-muted-foreground">
            {t("footer_brand_statement")}
          </p>
          <p className="mt-3 max-w-xs font-semibold">{t("footer_app_soon")}</p>
        </div>

        <nav aria-label={t("open_menu")} className="grid grid-cols-2 gap-8 sm:grid-cols-3">
          {groups.map((group) => (
            <div key={group.title}>
              <h2 className="font-sans text-base font-semibold">{group.title}</h2>
              <ul className="mt-1.5">
                {group.links.map((link) => (
                  <li key={link.to}>
                    <Link
                      to={link.to}
                      className="flex min-h-11 items-center text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>

        <div>
          <h2 className="font-sans text-base font-semibold">{t("footer_newsletter_title")}</h2>
          <p className="mt-1.5 text-muted-foreground">{t("footer_newsletter_sub")}</p>
          <div className="mt-4">
            <NewsletterForm
              lang={lang}
              placeholder={t("footer_newsletter_placeholder")}
              ctaLabel={t("footer_newsletter_cta")}
              successMessage={t("footer_newsletter_success")}
              errorMessage={t("footer_newsletter_error")}
              invalidMessage={t("footer_newsletter_invalid")}
            />
          </div>
        </div>
      </div>
      <div className="border-t">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-5 text-sm text-muted-foreground sm:px-6">
          <p>{t("footer_copyright", { year: new Date().getFullYear() })}</p>
          <LanguageSwitcher variant="footer" />
        </div>
      </div>
    </footer>
  );
}
