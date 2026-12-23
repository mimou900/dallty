import { useEffect, useState } from "react";
import { useNavigate, useRouter } from "@tanstack/react-router";
import { ArrowLeft } from "@/components/icons";
import { VerifiedBadge } from "@/components/shared/verified-badge";
import { useAuth } from "@/features/auth/use-auth";
import { LanguageSwitcher } from "@/components/shared/language-switcher";
import { useTranslation } from "@/lib/i18n/hooks";
import { FavoriteButton } from "@/features/business/components/favorite-button";
import { ShareButton } from "@/features/business/components/profile-kit";
import type { BookingFlow } from "@/features/booking/use-booking-flow";

export function BusinessPageHeader({ flow }: { flow: BookingFlow }) {
  const { user } = useAuth();
  const router = useRouter();
  const navigate = useNavigate();
  const { t: tc } = useTranslation("client");
  const { tab, business } = flow;

  // Whether this tab has Dallty pages behind it, i.e. the customer clicked here rather than
  // opening a shared link. A direct link gets a quieter header, with no language switcher.
  // Read after mount: the server cannot know, and guessing would not match.
  const [cameFromApp, setCameFromApp] = useState(false);
  useEffect(() => setCameFromApp(router.history.canGoBack()), [router]);

  return (
    <header className="sticky top-0 z-40 px-3 pt-3 sm:px-4">
      <div
        className={`glass-chrome mx-auto flex items-center gap-2 rounded-4xl p-1.5 ${
          tab === "book" ? "max-w-3xl" : "max-w-7xl"
        }`}
      >
        <button
          type="button"
          onClick={() =>
            router.history.canGoBack() ? router.history.back() : navigate({ to: "/" })
          }
          aria-label={tc("back")}
          className="grid size-11 shrink-0 place-items-center rounded-full transition-colors hover:bg-secondary"
        >
          <ArrowLeft className="size-5 rtl:rotate-180" />
        </button>
        <p className="flex min-w-0 items-center gap-1.5 truncate font-semibold">
          <span className="truncate">{business?.name ?? tc("loading")}</span>
          {business?.is_verified ? <VerifiedBadge /> : null}
        </p>

        {business && (
          <div className="ms-auto flex">
            <ShareButton compact title={business.name} path={`/business/${business.slug}`} />
          </div>
        )}
        {business && user && (
          <FavoriteButton kind="business" targetId={business.id} label={business.name} />
        )}
        {cameFromApp && <LanguageSwitcher variant="icon" />}
      </div>
    </header>
  );
}
