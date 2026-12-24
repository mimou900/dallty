import type { ReactNode } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import {
  Heart,
  Briefcase,
  Calendar,
  ChevronDown,
  Home,
  Dashboard,
  Search,
  Store,
  User,
  Users,
} from "@/components/icons";

import wordmarkUrl from "@/assets/dallty-wordmark.webp";
import wordmarkAvif220 from "@/assets/dallty-wordmark-220.avif";
import wordmarkAvif360 from "@/assets/dallty-wordmark-360.avif";
import wordmarkWebp220 from "@/assets/dallty-wordmark-220.webp";
import wordmarkWebp360 from "@/assets/dallty-wordmark-360.webp";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useAuth } from "@/features/auth/use-auth";
import { landingForRoles } from "@/features/auth/post-login";
import { useTranslation } from "@/lib/i18n/hooks";
import type { NamespaceKeyMap } from "@/lib/i18n/keys.gen";
import { LanguageSwitcher } from "@/components/shared/language-switcher";
import { NotificationCenter } from "@/features/notifications/components/notification-center";
import { supabase } from "@/integrations/supabase/client";

type NavProps = {
  /** Takes the place of the links on desktop and of the whole bar on phones
   *  (the results page puts its search here). */
  children?: ReactNode;
};

function buildLegacyM(t: (key: NamespaceKeyMap["common"]) => string) {
  return {
    open: "Menu",
    close: "Close menu",
    customers: t("menu.customers"),
    business: t("menu.business"),
    explore: t("menu.explore"),
    search: t("menu.search"),
    bookings: t("menu.bookings"),
    favorites: t("menu.favorites"),
    account: t("menu.account"),
    notifications: t("menu.notifications"),
    dashboard: t("menu.dashboard"),
    listBusiness: t("menu.list_business"),
    businessSignIn: t("menu.business_sign_in"),
    staffSignIn: t("menu.staff_sign_in"),
    mySalon: t("menu.my_salon"),
    businessDashboard: t("menu.business_dashboard"),
    createAccount: t("menu.create_account"),
    signOut: t("menu.sign_out"),
    language: t("language"),
  };
}

/** Customer-first links, always the top priority in every menu. */
function useNavLinks() {
  const { user, roles } = useAuth();
  const { t } = useTranslation("common");
  const m = buildLegacyM(t);
  const home = landingForRoles(roles);
  const isManager = home !== "/bookings";

  const customer = [
    { to: "/" as const, label: m.explore, icon: Home },
    { to: "/search" as const, label: m.search, icon: Search },
    { to: "/bookings" as const, label: m.bookings, icon: Calendar },
    { to: "/favorites" as const, label: m.favorites, icon: Heart },
    { to: "/profile" as const, label: m.account, icon: User },
  ];

  // Salons sign in on their own page. A signed-in client sees it too: it is where they open or
  // join a salon, with this account or another one.
  const business = isManager
    ? [{ to: home, label: m.businessDashboard, icon: Dashboard }]
    : [
        { to: "/business/signup" as const, label: m.listBusiness, icon: Store },
        { to: "/business/login" as const, label: m.businessSignIn, icon: Briefcase },
        { to: "/staff/signup" as const, label: m.staffSignIn, icon: Users },
      ];

  return { customer, business, user, home, isManager, m };
}

/** Compact trigger + panel, reusable on pages that keep their own contextual header. */
/** Where sign-in should send the visitor back to (keeps a half-made booking). */
function useReturnPath() {
  return useRouterState({
    select: (state) => state.location.pathname + state.location.searchStr,
  });
}

/** Full public header: logo, customer links, demoted business menu, account action. */
export function SiteHeader({ children }: NavProps) {
  const { t: tc } = useTranslation("client");
  const returnPath = useReturnPath();
  const { customer, business, user, home, isManager, m } = useNavLinks();
  const { t } = useTranslation("common");

  async function signOut() {
    await supabase.auth.signOut();
  }

  return (
    <header
      className="sticky top-0 z-(--z-nav) px-3 sm:px-4"
      style={{ paddingTop: "max(0.75rem, env(safe-area-inset-top))" }}
    >
      <div className="glass-chrome mx-auto flex max-w-7xl items-center gap-2 rounded-4xl py-1.5 ps-3 pe-1.5 sm:ps-4 sm:gap-4">
        {children && <div className="-ms-2.5 min-w-0 flex-1 lg:hidden">{children}</div>}
        <Link
          to="/"
          className={`min-h-11 shrink-0 items-center ${children ? "hidden lg:flex" : "flex"}`}
        >
          <picture>
            <source
              type="image/avif"
              sizes="107px"
              srcSet={`${wordmarkAvif220} 220w, ${wordmarkAvif360} 360w`}
            />
            <source
              type="image/webp"
              sizes="107px"
              srcSet={`${wordmarkWebp220} 220w, ${wordmarkWebp360} 360w`}
            />
            <img
              src={wordmarkUrl}
              alt={t("brand")}
              width={360}
              height={121}
              className="h-7 w-auto object-contain sm:h-8"
            />
          </picture>
        </Link>

        {children && (
          <div className="mx-auto hidden w-full min-w-0 max-w-2xl lg:block">{children}</div>
        )}

        <div className={`ms-auto items-center gap-1 ${children ? "hidden lg:flex" : "flex"}`}>
          {/* Customer links first */}
          <nav
            aria-label={tc("primary")}
            className={`hidden items-center pe-1 ${children ? "" : "lg:flex"}`}
          >
            {customer.slice(0, 4).map(({ to, label }) => (
              <Link
                key={to}
                to={to}
                activeOptions={{ exact: to === "/" }}
                activeProps={{ className: "text-foreground" }}
                inactiveProps={{ className: "text-muted-foreground" }}
                className="flex min-h-11 items-center rounded-xl px-3 font-semibold whitespace-nowrap transition-colors hover:bg-secondary hover:text-foreground"
              >
                {label}
              </Link>
            ))}
          </nav>

          {/* Business links tucked into a secondary menu */}
          <DropdownMenu>
            <DropdownMenuTrigger
              className={`hidden min-h-11 items-center gap-1 rounded-xl px-3 font-semibold whitespace-nowrap text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground ${
                children ? "" : "lg:flex"
              }`}
            >
              {m.business}
              <ChevronDown className="size-4" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60 glass">
              <DropdownMenuLabel>{m.business}</DropdownMenuLabel>
              <DropdownMenuSeparator />
              {business.map(({ to, label, icon: Icon }) => (
                <DropdownMenuItem key={to + label} asChild>
                  <Link to={to} className="flex items-center gap-2 font-semibold">
                    <Icon className="size-4" />
                    {label}
                  </Link>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          {isManager && (
            <Link
              to={home}
              className="press flex min-h-11 shrink-0 items-center gap-2 rounded-2xl glass-soft px-3 font-semibold lg:hidden"
            >
              <Store aria-hidden className="size-5" />
              <span className="max-[359px]:sr-only">{m.mySalon}</span>
            </Link>
          )}

          <NotificationCenter variant="glass" />

          <LanguageSwitcher variant="icon" />

          {user ? (
            <DropdownMenu>
              <DropdownMenuTrigger className="hidden min-h-11 shrink-0 items-center gap-2 rounded-full bg-primary px-4 font-semibold text-primary-foreground transition-colors duration-150 hover:bg-primary-hover lg:flex">
                <User className="size-4" />
                {m.account}
                <ChevronDown className="size-4" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56 glass">
                {isManager && (
                  <DropdownMenuItem asChild>
                    <Link to={home} className="font-semibold">
                      {m.dashboard}
                    </Link>
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem asChild>
                  <Link to="/bookings" className="font-semibold">
                    {m.bookings}
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link to="/favorites" className="font-semibold">
                    {m.favorites}
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link to="/profile" className="font-semibold">
                    {m.account}
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onSelect={() => void signOut()}
                  className="font-semibold text-destructive"
                >
                  {m.signOut}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            <Link
              to="/auth"
              search={{ next: returnPath }}
              className="flex min-h-11 shrink-0 items-center rounded-full bg-primary px-3.5 text-sm font-semibold whitespace-nowrap text-primary-foreground sm:text-base transition-colors hover:bg-primary-hover sm:px-5"
            >
              {t("sign_in")}
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
