import { Fragment, useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  BarChart3,
  Bell,
  Building2,
  ShieldCheck,
  CalendarDays,
  ClipboardList,
  Clock,
  CreditCard,
  Globe,
  KeyRound,
  LayoutDashboard,
  Link2,
  LogOut,
  Mail,
  Menu,
  Moon,
  Phone,
  Plus,
  Scissors,
  Search,
  Settings,
  Star,
  Store,
  Sun,
  Tags,
  Users,
  UserCog,
  Wallet,
} from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useActiveBusiness, useMyMembership, useMyStaffRecord } from "@/lib/admin";
import { AddBookingProvider, useAddBooking } from "@/components/admin/add-booking";
import { Button } from "@/components/ui/button";
import { ResponsiveSheet } from "@/components/ui/responsive-sheet";
import { Switch } from "@/components/ui/switch";
import { IconTile, toneAt } from "@/components/dallty/tone";
import { NotificationCenter } from "@/components/dallty/notification-center";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import wordmarkUrl from "@/assets/dallty-wordmark.webp";
import { LANGUAGES, useLocale } from "@/lib/i18n";
import { useTranslation } from "@/lib/i18n/hooks";
import { preloadNamespaces } from "@/lib/i18n/loader";
import type { NamespaceKeyMap } from "@/lib/i18n/keys.gen";

type ShellNamespace =
  | "common"
  | "booking"
  | "desk"
  | "customer"
  | "services"
  | "staff"
  | "reviews"
  | "payments"
  | "reports"
  | "settings"
  | "platform";

type NavItem = {
  to: string;
  namespace: ShellNamespace;
  labelKey: string;
  icon: typeof LayoutDashboard;
  exact?: boolean;
  /** Rendered as a disabled "Coming soon" row. */
  soon?: boolean;
};

type NavSection = { labelKey: string; items: NavItem[] };

/** Owner / manager back-office, grouped by the way a business actually runs. */
export const ADMIN_SECTIONS: NavSection[] = [
  {
    labelKey: "section_today",
    items: [
      {
        to: "/admin",
        namespace: "desk",
        labelKey: "today",
        icon: Sun,
        exact: true,
      },
      { to: "/admin/calendar", namespace: "booking", labelKey: "nav_calendar", icon: CalendarDays },
      {
        to: "/admin/appointments",
        namespace: "desk",
        labelKey: "nav_bookings",
        icon: ClipboardList,
      },
      {
        to: "/admin/confirmations",
        namespace: "desk",
        labelKey: "nav_calls",
        icon: Phone,
      },
    ],
  },
  {
    labelKey: "section_business",
    items: [
      { to: "/admin/customers", namespace: "desk", labelKey: "nav_clients", icon: Users },
      { to: "/admin/services", namespace: "desk", labelKey: "nav_services", icon: Scissors },
      { to: "/admin/staff", namespace: "desk", labelKey: "nav_team", icon: UserCog },
      { to: "/admin/availability", namespace: "desk", labelKey: "nav_hours", icon: Clock },
      { to: "/admin/reviews", namespace: "reviews", labelKey: "nav_reviews", icon: Star },
    ],
  },
  {
    labelKey: "section_finance",
    items: [
      { to: "/admin/payments", namespace: "payments", labelKey: "nav_payments", icon: Wallet },
      { to: "/admin/reports", namespace: "desk", labelKey: "nav_money", icon: BarChart3 },
      {
        to: "/admin/billing",
        namespace: "desk",
        labelKey: "nav_plan",
        icon: CreditCard,
      },
    ],
  },
  {
    labelKey: "section_account",
    items: [
      {
        to: "/admin/notifications",
        namespace: "common",
        labelKey: "menu.notifications",
        icon: Bell,
      },
      {
        to: "/admin/settings",
        namespace: "desk",
        labelKey: "nav_settings",
        icon: Settings,
      },
      {
        to: "/admin/marketplace",
        namespace: "desk",
        labelKey: "nav_page",
        icon: Store,
      },
    ],
  },
];

export const ADMIN_NAV: NavItem[] = ADMIN_SECTIONS.flatMap((s) => s.items).filter((i) => !i.soon);

/** Reduced menu for specialists: their own book only. */
export const STAFF_SECTIONS: NavSection[] = [
  {
    labelKey: "section_my_work",
    items: [
      {
        to: "/admin/my-appointments",
        namespace: "desk",
        labelKey: "today",
        icon: Sun,
      },
      {
        to: "/admin/calendar",
        namespace: "booking",
        labelKey: "nav_my_calendar",
        icon: CalendarDays,
      },
      { to: "/admin/availability", namespace: "desk", labelKey: "nav_my_hours", icon: Clock },
    ],
  },
  {
    labelKey: "section_feedback",
    items: [{ to: "/admin/reviews", namespace: "reviews", labelKey: "nav_reviews", icon: Star }],
  },
];

const ALL_PAGES = ADMIN_SECTIONS.flatMap((s) => s.items.map((i) => i.to));
/** A page keeps its colour in every menu. */
const toneIndex = (to: string) => Math.max(0, ALL_PAGES.indexOf(to));

/** Pages laid out in one narrow column; their title lines up with it. */
const NARROW = [
  "/admin/availability",
  "/admin/customers",
  "/admin/payments",
  "/admin/appointments",
  "/admin/confirmations",
  "/admin/reviews",
  "/admin/notifications",
  "/admin/reports",
  "/admin/billing",
  "/admin/marketplace",
  "/admin/settings",
];

export const STAFF_NAV: NavItem[] = STAFF_SECTIONS.flatMap((s) => s.items);

export const PLATFORM_NAV: NavItem[] = [
  {
    to: "/admin/platform/overview",
    namespace: "platform",
    labelKey: "nav_overview",
    icon: BarChart3,
  },
  {
    to: "/admin/platform/directory",
    namespace: "platform",
    labelKey: "nav_directory",
    icon: Search,
  },
  {
    to: "/admin/platform/businesses",
    namespace: "platform",
    labelKey: "nav_businesses",
    icon: Building2,
  },
  {
    to: "/admin/platform/marketplace",
    namespace: "platform",
    labelKey: "nav_marketplace_approvals",
    icon: Store,
  },
  {
    to: "/admin/platform/users",
    namespace: "platform",
    labelKey: "nav_users",
    icon: ShieldCheck,
  },
  {
    to: "/admin/platform/categories",
    namespace: "platform",
    labelKey: "nav_categories",
    icon: Tags,
  },
  {
    to: "/admin/platform/reserved-slugs",
    namespace: "platform",
    labelKey: "nav_reserved_slugs",
    icon: Link2,
  },
  {
    to: "/admin/platform/email-domains",
    namespace: "platform",
    labelKey: "nav_email_domains",
    icon: Mail,
  },
  {
    to: "/admin/platform/countries",
    namespace: "platform",
    labelKey: "nav_countries",
    icon: Globe,
  },
  {
    to: "/admin/platform/auth-policies",
    namespace: "platform",
    labelKey: "nav_auth_policies",
    icon: KeyRound,
  },
  {
    to: "/admin/platform/reconciliation",
    namespace: "platform",
    labelKey: "nav_reconciliation",
    icon: Wallet,
  },
  {
    to: "/admin/platform/subscription-plans",
    namespace: "platform",
    labelKey: "nav_subscription_plans",
    icon: CreditCard,
  },
];

/* ---------------------------------- theme --------------------------------- */

function useTheme() {
  const [theme, setTheme] = useState<"light" | "dark">("light");
  useEffect(() => {
    const stored = window.localStorage.getItem("dallty:theme");
    const initial =
      stored === "dark" || stored === "light"
        ? stored
        : window.matchMedia("(prefers-color-scheme: dark)").matches
          ? "dark"
          : "light";
    setTheme(initial);
  }, []);
  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
    window.localStorage.setItem("dallty:theme", theme);
  }, [theme]);
  return { theme, toggle: () => setTheme((t) => (t === "dark" ? "light" : "dark")) };
}

/* ------------------------------ command palette --------------------------- */

function GlobalCommand({
  open,
  onOpenChange,
  label,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  label: (item: NavItem) => string;
}) {
  const { t: tCommon } = useTranslation("common");
  const { t: tCustomer } = useTranslation("customer");
  const { t: tStaff } = useTranslation("staff");
  const { t: tServices } = useTranslation("services");
  const navigate = useNavigate();
  const [term, setTerm] = useState("");
  const q = term.trim();

  const results = useQuery({
    queryKey: ["admin-command", q],
    enabled: open && q.length >= 2,
    queryFn: async () => {
      const like = `%${q}%`;
      const [customers, services, staff] = await Promise.all([
        supabase.from("profiles").select("id, full_name, phone").ilike("full_name", like).limit(5),
        supabase.from("services").select("id, name, business_id").ilike("name", like).limit(5),
        supabase
          .from("staff")
          .select("id, full_name, business_id")
          .ilike("full_name", like)
          .limit(5),
      ]);
      return {
        customers: customers.data ?? [],
        services: services.data ?? [],
        staff: staff.data ?? [],
      };
    },
  });

  function go(to: string) {
    onOpenChange(false);
    setTerm("");
    navigate({ to });
  }

  return (
    <CommandDialog open={open} onOpenChange={onOpenChange}>
      <CommandInput
        placeholder={tCommon("palette_placeholder")}
        value={term}
        onValueChange={setTerm}
      />
      <CommandList>
        <CommandEmpty>{tCommon("palette_no_matches")}</CommandEmpty>
        <CommandGroup heading={tCommon("palette_go_to")}>
          {ADMIN_NAV.map((item) => (
            <CommandItem key={item.to} value={`nav ${label(item)}`} onSelect={() => go(item.to)}>
              <item.icon className="mr-2 size-4" />
              {label(item)}
            </CommandItem>
          ))}
        </CommandGroup>
        {results.data?.customers.length ? (
          <>
            <CommandSeparator />
            <CommandGroup heading={tCustomer("palette_heading")}>
              {results.data.customers.map((c) => (
                <CommandItem
                  key={c.id}
                  value={`customer ${c.full_name}`}
                  onSelect={() => go("/admin/customers")}
                >
                  <Users className="mr-2 size-4" />
                  {c.full_name || tCommon("palette_unnamed")}
                </CommandItem>
              ))}
            </CommandGroup>
          </>
        ) : null}
        {results.data?.staff.length ? (
          <CommandGroup heading={tStaff("palette_heading")}>
            {results.data.staff.map((s) => (
              <CommandItem
                key={s.id}
                value={`staff ${s.full_name}`}
                onSelect={() => go("/admin/staff")}
              >
                <UserCog className="mr-2 size-4" />
                {s.full_name}
              </CommandItem>
            ))}
          </CommandGroup>
        ) : null}
        {results.data?.services.length ? (
          <CommandGroup heading={tServices("palette_heading")}>
            {results.data.services.map((s) => (
              <CommandItem
                key={s.id}
                value={`service ${s.name}`}
                onSelect={() => go("/admin/services")}
              >
                <Scissors className="mr-2 size-4" />
                {s.name}
              </CommandItem>
            ))}
          </CommandGroup>
        ) : null}
      </CommandList>
    </CommandDialog>
  );
}

/* --------------------------------- shell ---------------------------------- */

export function AdminShell({ children }: { children: ReactNode }) {
  const { theme, toggle: toggleTheme } = useTheme();
  const { lang: locale, setLang } = useLocale();
  const { user, hasRole } = useAuth();
  const isPlatformAdmin = hasRole("super_admin") || hasRole("admin");
  const { isStaffOnly } = useMyStaffRecord();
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
        .select("id, name, marketplace_status, trial_ends_at")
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
    navigate({ to: "/auth", search: { next: undefined }, replace: true });
  }

  const renderTile = (item: NavItem) => (
    <Link
      key={item.to}
      to={item.to}
      className={`press flex min-h-28 flex-col items-center justify-center gap-2 rounded-3xl border bg-card p-2 text-center text-sm font-semibold leading-tight ${
        pathname === item.to ? "border-2 border-primary" : ""
      }`}
    >
      <IconTile icon={item.icon} tone={toneAt(toneIndex(item.to))} className="size-12" />
      {label(item)}
    </Link>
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
        className={`press flex min-h-12 items-center gap-3 rounded-2xl px-2 py-1 font-semibold transition-colors ${
          active ? "bg-primary text-primary-foreground" : "hover:bg-secondary"
        }`}
      >
        <IconTile
          icon={item.icon}
          tone={toneAt(toneIndex(item.to))}
          className="size-9 rounded-xl"
        />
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
  const canAdd = !isPlatformAdmin && reducedRoleKey !== "confirmation_member";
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

        <ResponsiveSheet open={mobileOpen} onOpenChange={setMobileOpen} title={tDesk("menu")} tall>
          <div className="space-y-5 pb-6">
            {isPlatformAdmin ? (
              nav
            ) : (
              <nav className="grid grid-cols-3 gap-2">
                {businessSections.flatMap((section) => section.items).map(renderTile)}
              </nav>
            )}
            {preferences}
          </div>
        </ResponsiveSheet>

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
                <p className="mx-auto mb-6 max-w-2xl rounded-2xl bg-[#ffe08a] p-4 font-semibold text-[#3d2c00]">
                  {ownedBusiness.data.marketplace_status === "pending_review"
                    ? tSettings("banner_pending_review")
                    : ownedBusiness.data.marketplace_status === "rejected"
                      ? tSettings("banner_rejected")
                      : ownedBusiness.data.marketplace_status === "hidden"
                        ? tSettings("banner_hidden")
                        : tSettings("banner_not_listed")}
                </p>
              )}
            {!ownTitle && (
              <h1
                className={`mb-5 text-h1 ${NARROW.includes(pathname) ? "mx-auto max-w-2xl" : ""}`}
              >
                {current ? label(current) : tCommon("brand_business")}
              </h1>
            )}
            {children}
          </main>
        </div>

        {tabs.length > 0 && (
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
                    <item.icon aria-hidden className="size-6" />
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

function AddButton({ label, round }: { label: string; round?: boolean }) {
  const add = useAddBooking();
  return round ? (
    <button
      type="button"
      onClick={() => add()}
      className="flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs font-bold"
    >
      <span className="grid size-10 place-items-center rounded-full bg-lime text-lime-foreground">
        <Plus aria-hidden className="size-6" strokeWidth={2.5} />
      </span>
      {label}
    </button>
  ) : (
    <Button variant="lime" size="lg" onClick={() => add()}>
      <Plus /> {label}
    </Button>
  );
}
