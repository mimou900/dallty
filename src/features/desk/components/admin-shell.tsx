import { Fragment, useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { LogOut, Menu, Moon, Plus, Search, User } from "@/components/icons";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/features/auth/use-auth";
import { useActiveBusiness, useMyMembership } from "@/features/desk/queries/businesses";
import { useMyPlaces } from "@/features/desk/queries/staff";
import { AddBookingProvider, useAddBooking } from "@/features/desk/components/add-booking";
import { Button } from "@/components/ui/button";
import { FullPage } from "@/components/ui/full-page";
import { Switch } from "@/components/ui/switch";
import { ROW, RowBody, RowGroup } from "@/components/shared/row-list";
import { NotificationCenter } from "@/features/notifications/components/notification-center";
import wordmarkUrl from "@/assets/dallty-wordmark.webp";
import { LANGUAGES, useLocale } from "@/lib/i18n";
import { useKeyboard } from "@/lib/use-keyboard";
import { useTranslation } from "@/lib/i18n/hooks";
import { preloadNamespaces } from "@/lib/i18n/loader";
import type { NamespaceKeyMap } from "@/lib/i18n/keys.gen";
import {
  type ShellNamespace,
  type NavItem,
  type NavSection,
  ADMIN_SECTIONS,
  ADMIN_NAV,
  STAFF_SECTIONS,
  NARROW,
  STAFF_NAV,
  PLATFORM_NAV,
} from "@/features/desk/navigation";
import { GlobalCommand } from "@/features/desk/components/command-palette";
import { useTheme } from "@/features/desk/use-theme";
import { useDeskDate } from "@/features/desk/desk-date";
import { getMySubscription } from "@/features/subscriptions/api/subscription.functions";
import { daysLeft, planIsOver } from "@/features/subscriptions/plan-days";

const MENU_TITLES: Record<string, NamespaceKeyMap["desk"]> = {
  section_today: "menu_day",
  section_my_work: "menu_day",
  section_business: "menu_salon",
  section_feedback: "menu_salon",
  section_finance: "menu_money",
  section_account: "menu_other",
};

/* --------------------------------- shell ---------------------------------- */

export function AdminShell({
  children,
  waiting = false,
}: {
  children: ReactNode;
  /** A professional no salon has accepted yet: their side of Dallty, with nothing in it. */
  waiting?: boolean;
}) {
  const { theme, toggle: toggleTheme } = useTheme();
  const { lang: locale, setLang } = useLocale();
  const { user, hasRole } = useAuth();
  const isPlatformAdmin = hasRole("super_admin") || hasRole("admin");
  const worksThere = useMyPlaces().isStaffOnly;
  const isStaffOnly = worksThere || waiting;
  // Project 11 §58-59: a receptionist/confirmation_member business_memberships role sees a
  // reduced nav (no financial/staff-management/settings sections) — resolved against the
  // first business they're a member of, same "active business" convention useActiveBusiness()
  // already uses elsewhere in the dashboard. Owners/managers/custom roles and anyone with no
  // membership row (the legacy owner_id-only path) keep the full ADMIN_SECTIONS unchanged.

  const { t: tCommon } = useTranslation("common");
  const { t: tDesk } = useTranslation("desk");
  const { t: tBooking } = useTranslation("booking");
  const { t: tCustomer } = useTranslation("customer");
  const { t: tServices } = useTranslation("services");
  const { t: tStaff } = useTranslation("staff");
  const { t: tReviews } = useTranslation("reviews");
  const { t: tPayments } = useTranslation("payments");
  const { t: tReports } = useTranslation("reports");
  const { t: tSettings } = useTranslation("settings");
  const { t: tPlatform } = useTranslation("platform");

  const T_BY_NAMESPACE: Record<ShellNamespace, (key: string) => string> = {
    common: tCommon as (key: string) => string,
    booking: tBooking as (key: string) => string,
    desk: tDesk as (key: string) => string,
    customer: tCustomer as (key: string) => string,
    services: tServices as (key: string) => string,
    staff: tStaff as (key: string) => string,
    reviews: tReviews as (key: string) => string,
    payments: tPayments as (key: string) => string,
    reports: tReports as (key: string) => string,
    settings: tSettings as (key: string) => string,
    platform: tPlatform as (key: string) => string,
  };

  function label(item: NavItem): string {
    return T_BY_NAMESPACE[item.namespace](item.labelKey);
  }

  useEffect(() => {
    void preloadNamespaces(locale, [
      "common",
      "booking",
      "desk",
      "customer",
      "services",
      "staff",
      "reviews",
      "payments",
      "reports",
      "settings",
      "platform",
    ]);
  }, [locale]);

  // Owners see a review banner until the platform team approves their business.
  const ownedBusiness = useQuery({
    queryKey: ["owned-business-status", user?.id, isPlatformAdmin],
    enabled: Boolean(user?.id) && !isPlatformAdmin,
    queryFn: async () => {
      const { data } = await supabase
        .from("businesses")
        .select("id, name, marketplace_status")
        .eq("owner_id", user!.id)
        .maybeSingle();
      return data;
    },
  });

  const { businessId: activeBusinessId } = useActiveBusiness();
  const myMembership = useMyMembership(activeBusinessId);
  const reducedRoleKey = myMembership.data?.isPrimaryOwner
    ? null
    : myMembership.data?.roleKey === "receptionist" ||
        myMembership.data?.roleKey === "confirmation_member"
      ? myMembership.data.roleKey
      : null;

  const navigate = useNavigate();
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  const [mobileOpen, setMobileOpen] = useState(false);
  const typing = useKeyboard() !== "closed";
  const [paletteOpen, setPaletteOpen] = useState(false);

  useEffect(() => setMobileOpen(false), [pathname]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (isPlatformAdmin && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [isPlatformAdmin]);

  const current = useMemo(
    () =>
      [...ADMIN_NAV, ...STAFF_NAV, ...PLATFORM_NAV]
        .sort((a, b) => b.to.length - a.to.length)
        .find((item) => pathname === item.to || pathname.startsWith(`${item.to}/`)),
    [pathname],
  );

  async function signOut() {
    await supabase.auth.signOut();
    navigate({ to: "/business/login", replace: true });
  }

  const renderRow = (item: NavItem) => (
    <li key={item.to}>
      <Link
        to={item.to}
        // The menu itself is a step in the history: take its place, so Back skips it.
        replace
        aria-current={pathname === item.to ? "page" : undefined}
        className={`${ROW} aria-[current]:bg-secondary`}
      >
        <RowBody icon={item.icon} label={label(item)} about={item.about ? tDesk(item.about) : ""} />
      </Link>
    </li>
  );

  const renderLink = (item: NavItem) => {
    const active = item.exact
      ? pathname === item.to
      : pathname === item.to || pathname.startsWith(`${item.to}/`);
    if (item.soon) {
      return (
        <span
          key={item.to}
          aria-disabled="true"
          className="flex min-h-11 cursor-not-allowed items-center gap-3 rounded-2xl px-3 text-sm font-bold text-muted-foreground/60"
        >
          <item.icon className="size-4 shrink-0" />
          <span className="truncate">{label(item)}</span>
          <span className="ms-auto shrink-0 rounded-full bg-secondary px-2 py-0.5 text-[10px] font-extrabold uppercase text-muted-foreground">
            {tCommon("soon")}
          </span>
        </span>
      );
    }
    return (
      <Link
        key={item.to}
        to={item.to}
        className={`press flex min-h-12 items-center gap-3 rounded-2xl px-3 py-1 font-semibold transition-colors ${
          active ? "bg-primary text-primary-foreground" : "hover:bg-secondary"
        }`}
      >
        <item.icon weight={active ? "fill" : "regular"} className="size-6 shrink-0" />
        <span>{label(item)}</span>
      </Link>
    );
  };

  const sectionHeading = (text: string) => (
    <span key={`h-${text}`} className="mt-4 px-3 text-sm text-muted-foreground">
      {text}
    </span>
  );

  // Project 11 §58-59: receptionist sees Today/Business sections minus staff management;
  // confirmation_member sees only the confirmation-adjacent items — neither gets Finance,
  // Settings, or Marketplace nav at all. Deliberately conservative (nav-level only, not yet
  // a full page-by-page permission audit) but real: closes the specific "receptionist sees
  // revenue cards they have no permission for" gap the brief calls out.
  const reducedSections: NavSection[] =
    reducedRoleKey === "confirmation_member"
      ? [
          {
            labelKey: "section_today",
            items: ADMIN_SECTIONS[0].items.filter((i) => i.to !== "/admin"),
          },
          {
            labelKey: "section_business",
            items: ADMIN_SECTIONS[1].items.filter((i) => i.to === "/admin/customers"),
          },
        ]
      : reducedRoleKey === "receptionist"
        ? [
            ADMIN_SECTIONS[0],
            {
              labelKey: "section_business",
              items: ADMIN_SECTIONS[1].items.filter((i) => i.to !== "/admin/staff"),
            },
          ]
        : [];

  // Platform admins own no business: they get the platform console first, then the
  // business modules scoped to whichever business they pick.
  const businessSections = isStaffOnly
    ? STAFF_SECTIONS
    : reducedRoleKey
      ? reducedSections
      : isPlatformAdmin
        ? ADMIN_SECTIONS.map((section) =>
            section.labelKey === "section_today"
              ? { ...section, items: section.items.filter((i) => i.to !== "/admin") }
              : section.labelKey === "section_account"
                ? {
                    ...section,
                    items: section.items.filter((i) => i.to !== "/admin/marketplace"),
                  }
                : section,
          ).filter((section) => section.items.length > 0)
        : ADMIN_SECTIONS;

  const nav = (
    <nav className="flex flex-col gap-1">
      {isPlatformAdmin && (
        <div className="flex flex-col gap-1">
          {sectionHeading(tPlatform("nav_section_label"))}
          {PLATFORM_NAV.map(renderLink)}
        </div>
      )}
      {isPlatformAdmin ? sectionHeading(tPlatform("manage_any_business")) : null}
      {businessSections.map((section) => (
        <div key={section.labelKey} className="flex flex-col gap-1">
          {section.labelKey !== "section_today" &&
            section.labelKey !== "section_my_work" &&
            sectionHeading(tCommon(section.labelKey as NamespaceKeyMap["common"]))}
          {section.items.map(renderLink)}
        </div>
      ))}
    </nav>
  );

  // The thumb bar: the few pages used all day. Everything else is one tap away in Menu.
  const allowed = businessSections.flatMap((section) => section.items);
  const today = isStaffOnly ? "/admin/my-appointments" : "/admin";
  const tabs = isPlatformAdmin
    ? []
    : [today, "/admin/calendar", isStaffOnly ? "/admin/availability" : "/admin/customers"]
        .map((to) => allowed.find((item) => item.to === to))
        .filter((item): item is NavItem => Boolean(item));
  const canAdd = !waiting && !isPlatformAdmin && reducedRoleKey !== "confirmation_member";
  const isActive = (item: NavItem) =>
    item.exact ? pathname === item.to : pathname.startsWith(item.to);

  const preferences = (
    <div className="space-y-3 border-t pt-4">
      <div role="group" aria-label={tDesk("language")} className="grid grid-cols-3 gap-2">
        {LANGUAGES.map((l) => (
          <button
            key={l.code}
            type="button"
            lang={l.code}
            aria-pressed={locale === l.code}
            onClick={() => void setLang(l.code)}
            className={`min-h-11 rounded-2xl border text-sm font-semibold ${
              locale === l.code ? "border-primary bg-primary text-primary-foreground" : ""
            }`}
          >
            {l.native}
          </button>
        ))}
      </div>
      <label className="flex min-h-12 cursor-pointer items-center gap-3 px-3 font-semibold">
        <Moon className="size-5" />
        <span className="flex-1">{tDesk("dark")}</span>
        <Switch
          checked={theme === "dark"}
          onCheckedChange={toggleTheme}
          aria-label={tDesk("dark")}
        />
      </label>
      <Link
        to="/"
        className="flex min-h-12 w-full items-center gap-3 rounded-2xl px-3 font-semibold hover:bg-secondary"
      >
        <User className="size-5" /> {tDesk("client_side")}
      </Link>
      <button
        type="button"
        onClick={() => void signOut()}
        className="flex min-h-12 w-full items-center gap-3 rounded-2xl px-3 font-semibold hover:bg-secondary"
      >
        <LogOut className="size-5 rtl:rotate-180" /> {tCommon("menu.sign_out")}
      </button>
    </div>
  );

  // These pages write their own title.
  const ownTitle = pathname === "/admin/calendar" || (pathname === today && !isPlatformAdmin);

  const tabClass = (active: boolean) =>
    `flex min-h-14 w-full flex-col items-center justify-center gap-1 rounded-3xl text-xs ${
      active ? "font-bold text-primary" : "font-medium text-muted-foreground"
    }`;

  return (
    <AddBookingProvider>
      <div className="min-h-dvh bg-background">
        {/* Desktop sidebar */}
        <aside className="fixed inset-y-0 start-0 z-40 hidden w-68 flex-col gap-4 overflow-y-auto border-e bg-card p-4 lg:flex">
          <Link to="/" className="flex min-h-11 items-center px-3">
            <img
              src={wordmarkUrl}
              alt="Dallty"
              className="h-7 w-auto object-contain dark:brightness-0 dark:invert"
            />
          </Link>
          {canAdd && <AddButton label={tDesk("add")} />}
          <div className="flex-1">{nav}</div>
          {preferences}
        </aside>

        <FullPage open={mobileOpen} onOpenChange={setMobileOpen} title={tDesk("menu")}>
          <div className="space-y-5 pb-6">
            {isPlatformAdmin ? (
              nav
            ) : (
              <nav className="space-y-5">
                {businessSections.map((section) => (
                  <RowGroup key={section.labelKey} title={tDesk(MENU_TITLES[section.labelKey])}>
                    {section.items.map(renderRow)}
                  </RowGroup>
                ))}
              </nav>
            )}
            {preferences}
          </div>
        </FullPage>

        <div className="lg:ps-68">
          <header className="sticky top-0 z-30 flex items-center gap-2 border-b bg-background px-4 py-2 sm:px-6">
            <Link to="/" className="flex min-h-11 items-center lg:hidden">
              <img
                src={wordmarkUrl}
                alt="Dallty"
                className="h-7 w-auto object-contain dark:brightness-0 dark:invert"
              />
            </Link>
            {isPlatformAdmin && (
              <button
                type="button"
                aria-label={tCommon("palette_placeholder")}
                onClick={() => setPaletteOpen(true)}
                className="ms-auto grid size-11 place-items-center rounded-full hover:bg-secondary lg:ms-0"
              >
                <Search className="size-5" />
              </button>
            )}
            <div className={isPlatformAdmin ? "lg:ms-auto" : "ms-auto"}>
              <NotificationCenter />
            </div>
            {!tabs.length && (
              <button
                type="button"
                aria-label={tCommon("open_menu")}
                onClick={() => setMobileOpen(true)}
                className="grid size-11 place-items-center rounded-full hover:bg-secondary lg:hidden"
              >
                <Menu className="size-6" />
              </button>
            )}
          </header>

          <main className="px-4 pb-32 pt-6 sm:px-6 lg:pb-16">
            {pathname === today &&
              ownedBusiness.data &&
              ownedBusiness.data.marketplace_status !== "approved" && (
                <p className="mx-auto mb-6 max-w-2xl rounded-2xl bg-wait p-4 font-semibold text-wait-foreground">
                  {ownedBusiness.data.marketplace_status === "pending_review"
                    ? tSettings("banner_pending_review")
                    : ownedBusiness.data.marketplace_status === "rejected"
                      ? tSettings("banner_rejected")
                      : ownedBusiness.data.marketplace_status === "hidden"
                        ? tSettings("banner_hidden")
                        : tSettings("banner_not_listed")}
                </p>
              )}
            {pathname === today && ownedBusiness.data && (
              <PlanBanner businessId={ownedBusiness.data.id} />
            )}
            {!ownTitle && !waiting && (
              <h1
                className={`mb-5 text-h1 ${NARROW.includes(pathname) ? "mx-auto max-w-2xl" : ""}`}
              >
                {current ? label(current) : tCommon("brand_business")}
              </h1>
            )}
            {children}
          </main>
        </div>

        {tabs.length > 0 && !typing && (
          <nav
            aria-label={tDesk("menu")}
            className="fixed inset-x-0 bottom-0 z-(--z-nav) border-t bg-card px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-1 lg:hidden"
          >
            <div className="mx-auto flex max-w-md items-center justify-between *:w-auto *:min-w-12 *:flex-auto">
              {tabs.map((item, i) => (
                <Fragment key={item.to}>
                  {i === Math.floor((tabs.length + 1) / 2) && canAdd && (
                    <AddButton label={tDesk("add_short")} round />
                  )}
                  <Link
                    to={item.to}
                    aria-current={isActive(item) ? "page" : undefined}
                    className={tabClass(isActive(item))}
                  >
                    <item.icon weight={isActive(item) ? "fill" : "regular"} className="size-6" />
                    {label(item)}
                  </Link>
                </Fragment>
              ))}
              <button type="button" onClick={() => setMobileOpen(true)} className={tabClass(false)}>
                <Menu aria-hidden className="size-6" />
                {tDesk("menu")}
              </button>
            </div>
          </nav>
        )}

        <GlobalCommand open={paletteOpen} onOpenChange={setPaletteOpen} label={label} />
      </div>
    </AddBookingProvider>
  );
}

/** Only when there is something to do: the plan ends within days, or already has. */
function PlanBanner({ businessId }: { businessId: string }) {
  const { t } = useTranslation("desk");
  const show = useDeskDate();
  const { data } = useQuery({
    queryKey: ["admin-billing", businessId],
    queryFn: () => getMySubscription({ data: { businessId } }),
    staleTime: 5 * 60_000,
    retry: false,
  });
  const sub = data?.subscription;
  if (!sub?.current_period_end) return null;
  const state = { ...sub, plan: sub.subscription_plans };
  const left = daysLeft(sub);
  if (!Number(state.plan?.monthly_price) || left === null || left > 5) return null;
  const over = planIsOver(state);
  const lastDay = new Date(
    Date.parse(sub.current_period_end) + (state.plan?.grace_period_days ?? 0) * 86_400_000,
  );
  return (
    <div className="mx-auto mb-6 max-w-2xl rounded-2xl bg-wait p-4 text-wait-foreground">
      <p className="font-semibold">
        {over
          ? t("plan_banner_over")
          : left > 0
            ? t("plan_banner_left", { v1: show.day(sub.current_period_end) })
            : t("plan_banner_late", { v1: show.day(lastDay) })}
      </p>
      <Button asChild variant="lime" size="lg" className="mt-3 w-full">
        <Link to="/admin/billing">{t("plan_banner_go")}</Link>
      </Button>
    </div>
  );
}

function AddButton({ label, round }: { label: string; round?: boolean }) {
  const add = useAddBooking();
  return round ? (
    <button
      type="button"
      onClick={() => add()}
      className="flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs font-bold"
    >
      <span className="grid size-10 place-items-center rounded-full bg-lime text-lime-foreground">
        <Plus aria-hidden className="size-6" weight="bold" />
      </span>
      {label}
    </button>
  ) : (
    <Button variant="lime" size="lg" onClick={() => add()}>
      <Plus /> {label}
    </Button>
  );
}
