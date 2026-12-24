import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";

import wordmarkUrl from "@/assets/dallty-wordmark.webp";
import { LanguageSwitcher } from "@/components/shared/language-switcher";
import { PropImage, type PropName } from "@/components/shared/prop-image";
import { useTranslation } from "@/lib/i18n/hooks";

/** Sign-in and sign-up screens: logo, language and one thing to do. */
export function SimplePage({
  prop,
  business = false,
  children,
}: {
  prop: PropName;
  /** Says next to the logo that this is the salons' side. */
  business?: boolean;
  children: ReactNode;
}) {
  const { t } = useTranslation("common");
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-2">
      <div className="hidden bg-pink-soft lg:block">
        <div className="sticky top-0 grid h-dvh place-items-center">
          <PropImage name={prop} eager className="size-[min(30rem,70%)]" />
        </div>
      </div>
      <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-5 pt-4">
        <div className="flex items-center justify-between">
          <Link to="/" className="flex min-h-11 items-center gap-2">
            <img src={wordmarkUrl} alt="Dallty" className="h-8 w-auto object-contain" />
            {business && (
              <span className="rounded-full bg-primary px-3 py-1 text-sm font-semibold text-primary-foreground">
                {t("brand_business_subtitle")}
              </span>
            )}
          </Link>
          <LanguageSwitcher variant="icon" />
        </div>
        <div className="flex flex-1 flex-col pb-10 pt-6 has-[[data-action-bar]]:pb-0 lg:justify-center">
          {children}
        </div>
      </main>
    </div>
  );
}
