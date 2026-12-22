import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  BarChart3,
  Bell,
  Building2,
  CalendarDays,
  Check,
  ChevronDown,
  Clock,
  CreditCard,
  Globe,
  Home,
  KeyRound,
  LifeBuoy,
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
  ShieldCheck,
  Star,
  Store,
  Sun,
  Tags,
  UserCog,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";

import wordmarkUrl from "@/assets/dallty-wordmark.webp";
import { LanguageSwitcher } from "@/components/dallty/language-switcher";
import { NotificationCenter } from "@/components/dallty/notification-center";
import { DeskProvider, useDeskActions } from "@/components/desk/desk-provider";
import { Button } from "@/components/ui/button";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ResponsiveSheet } from "@/components/ui/responsive-sheet";
import { supabase } from "@/integrations/supabase/client";
import { useAgendaLive, useDesk } from "@/lib/desk";
import { useTranslation } from "@/lib/i18n/hooks";
import type { NamespaceKeyMap } from "@/lib/i18n/keys.gen";
import { cn } from "@/lib/utils";

type NavItem = {
  to: string;
  labelKey: NamespaceKeyMap["desk"] | NamespaceKeyMap["platform"];
  icon: LucideIcon;
  exact?: boolean;
};
type NavSection = { labelKey: NamespaceKeyMap["desk"]; items: NavItem[] };

const TODAY: NavItem = { to: "/admin", labelKey: "nav_today", icon: Home, exact: true };
const MY_TODAY: NavItem = { to: "/admin/my-appointments", labelKey: "nav_today", icon: Home };
const CALENDAR: NavItem = { to: "/admin/calendar", labelKey: "nav_calendar", icon: CalendarDays };
const SEARCH: NavItem = { to: "/admin/appointments", labelKey: "nav_find", icon: Search };
const CALLS: NavItem = { to: "/admin/confirmations", labelKey: "nav_calls", icon: Phone };
const CLIENTS: NavItem = { to: "/admin/customers", labelKey: "nav_clients", icon: Users };
const HOURS: NavItem = { to: "/admin/availability", labelKey: "nav_hours", icon: Clock };
const REVIEWS: NavItem = { to: "/admin/reviews", labelKey: "nav_reviews", icon: Star };
const SERVICES: NavItem = { to: "/admin/services", labelKey: "nav_services", icon: Scissors };
const TEAM: NavItem = { to: "/admin/staff", labelKey: "nav_team", icon: UserCog };
const MARKETPLACE: NavItem = { to: "/admin/marketplace", labelKey: "nav_listing", icon: Store };

/** The back office, grouped by the way a salon runs. */
const OWNER_SECTIONS: NavSection[] = [
  { labelKey: "section_day", items: [TODAY, CALENDAR, SEARCH, CALLS, CLIENTS] },
  { labelKey: "section_salon", items: [SERVICES, TEAM, HOURS, REVIEWS] },
  {
    labelKey: "section_money",
    items: [
      { to: "/admin/payments", labelKey: "nav_payments", icon: Wallet },
      { to: "/admin/reports", labelKey: "nav_reports", icon: BarChart3 },
    ],
  },
  {
    labelKey: "section_account",
    items: [
      { to: "/admin/settings", labelKey: "nav_settings", icon: Settings },
      MARKETPLACE,
      { to: "/admin/billing", labelKey: "nav_billing", icon: CreditCard },
      { to: "/admin/notifications", labelKey: "nav_alerts", icon: Bell },
    ],
  },
];

/** A specialist: their own book, hours and reviews. */
const STAFF_SECTIONS: NavSection[] = [
  { labelKey: "section_my_work", items: [MY_TODAY, CALENDAR, SEARCH, HOURS, REVIEWS] },
];

/** Reception runs the day but sees neither money nor team management. */
const RECEPTION_SECTIONS: NavSection[] = [
  { labelKey: "section_day", items: [TODAY, CALENDAR, SEARCH, CALLS, CLIENTS] },
  { labelKey: "section_salon", items: [SERVICES, REVIEWS] },
];
const CONFIRMATION_SECTIONS: NavSection[] = [
  { labelKey: "section_day", items: [TODAY, CALENDAR, SEARCH, CALLS, CLIENTS] },
];

const ALL_ITEMS = OWNER_SECTIONS.flatMap((s) => s.items);

/** Pages that write their own title. */
const OWN_TITLE = [TODAY, MY_TODAY, CALENDAR, SEARCH, CALLS, CLIENTS, HOURS, REVIEWS].map(
  (i) => i.to,
);

const PLATFORM_NAV: NavItem[] = [
  {
    to: "/admin/platform/overview",
    labelKey: "nav_overview",
    icon: BarChart3,
  },
  {
    to: "/admin/platform/directory",
    labelKey: "nav_directory",
    icon: Search,
  },
  {
    to: "/admin/platform/businesses",
    labelKey: "nav_businesses",
    icon: Building2,
  },
  {
    to: "/admin/platform/marketplace",
    labelKey: "nav_marketplace_approvals",
    icon: Store,
  },
  {
    to: "/admin/platform/users",
    labelKey: "nav_users",
    icon: ShieldCheck,
  },
  {
    to: "/admin/platform/categories",
    labelKey: "nav_categories",
    icon: Tags,
  },
  {
    to: "/admin/platform/reserved-slugs",
    labelKey: "nav_reserved_slugs",
    icon: Link2,
  },
  {
    to: "/admin/platform/email-domains",
    labelKey: "nav_email_domains",
    icon: Mail,
  },
  {
    to: "/admin/platform/countries",
    labelKey: "nav_countries",
    icon: Globe,
  },
  {
    to: "/admin/platform/auth-policies",
    labelKey: "nav_auth_policies",
    icon: KeyRound,
  },
  {
    to: "/admin/platform/reconciliation",
    labelKey: "nav_reconciliation",
    icon: Wallet,
  },
  {
    to: "/admin/platform/subscription-plans",
    labelKey: "nav_subscription_plans",
    icon: CreditCard,
  },
];

/* ---------------------------------- theme --------------------------------- */

function useTheme() {
  const [theme, setTheme] = useState<"light" | "dark">("light");
  useEffect(() => {
    if (window.localStorage.getItem("dallty:theme") === "dark") setTheme("dark");
  }, []);
  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
  }, [theme]);
  const toggle = () => {
    const next = theme === "dark" ? "light" : "dark";
    window.localStorage.setItem("dallty:theme", next);
    setTheme(next);
  };
  return { theme, toggle };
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
          {[...PLATFORM_NAV, ...ALL_ITEMS].map((item) => (
            <CommandItem key={item.to} value={`nav ${label(item)}`} onSelect={() => go(item.to)}>
              <item.icon className="me-2 size-4" />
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
                  <Users className="me-2 size-4" />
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
                <UserCog className="me-2 size-4" />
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
                <Scissors className="me-2 size-4" />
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
  return (
    <DeskProvider>
      <Shell>{children}</Shell>
    </DeskProvider>
  );
}

const isActive = (item: NavItem, pathname: string) =>
  item.exact
    ? pathname.replace(/\/$/, "") === item.to
    : pathname === item.to || pathname.startsWith(`${item.to}/`);

function Shell({ children }: { children: ReactNode }) {
  const { t } = useTranslation("desk");
  const { t: tPlatform } = useTranslation("platform");
  const { t: tCommon } = useTranslation("common");
  const { theme, toggle: toggleTheme } = useTheme();
  const desk = useDesk();
  const { add } = useDeskActions();
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [moreOpen, setMoreOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  useAgendaLive();

  useEffect(() => setMoreOpen(false), [pathname]);

  const label = (item: NavItem) =>
    PLATFORM_NAV.includes(item)
      ? tPlatform(item.labelKey as NamespaceKeyMap["platform"])
      : t(item.labelKey as NamespaceKeyMap["desk"]);

  const sections = useMemo<NavSection[]>(() => {
    if (desk.isStaffOnly) return STAFF_SECTIONS;
    if (desk.frontDeskRole === "confirmation_member") return CONFIRMATION_SECTIONS;
    if (desk.frontDeskRole) return RECEPTION_SECTIONS;
    // Platform admins have their own overview and no listing of their own.
    if (desk.isPlatformAdmin)
      return OWNER_SECTIONS.map((s) => ({
        ...s,
        items: s.items.filter((i) => i !== TODAY && i !== MARKETPLACE),
      }));
    return OWNER_SECTIONS;
  }, [desk.isStaffOnly, desk.frontDeskRole, desk.isPlatformAdmin]);

  const tabs = desk.isPlatformAdmin
    ? PLATFORM_NAV.slice(0, 3)
    : desk.isStaffOnly
      ? [MY_TODAY, CALENDAR, HOURS]
      : [TODAY, CALENDAR, CLIENTS];

  const current = [...PLATFORM_NAV, ...ALL_ITEMS]
    .sort((a, b) => b.to.length - a.to.length)
    .find((item) => isActive(item, pathname));
  const showTitle = current && !OWN_TITLE.includes(current.to);

  useEffect(() => {
    if (!desk.isPlatformAdmin) return;
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [desk.isPlatformAdmin]);

  async function signOut() {
    await supabase.auth.signOut();
    navigate({ to: "/auth", search: { next: undefined }, replace: true });
  }

  const allSections: { title: string; items: NavItem[] }[] = [
    ...(desk.isPlatformAdmin
      ? [{ title: tPlatform("nav_section_label"), items: PLATFORM_NAV }]
      : []),
    ...sections.map((s) => ({ title: t(s.labelKey as NamespaceKeyMap["desk"]), items: s.items })),
  ];

  const menu = (skip: NavItem[] = []) =>
    allSections.map((section) => {
      const items = section.items.filter((i) => !skip.includes(i));
      if (!items.length) return null;
      return (
        <div key={section.title}>
          <p className="px-3 pb-1 pt-4 text-sm text-muted-foreground">{section.title}</p>
          <ul>
            {items.map((item) => {
              const active = isActive(item, pathname);
              return (
                <li key={item.to}>
                  <Link
                    to={item.to}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex min-h-11 items-center gap-3 rounded-2xl px-3 font-medium transition-colors",
                      active ? "bg-secondary text-primary" : "hover:bg-secondary/70",
                    )}
                  >
                    <item.icon aria-hidden className="size-5 shrink-0" />
                    <span className="truncate">{label(item)}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      );
    });

  const account = (
    <div className="mt-4 space-y-1 border-t pt-4">
      <LanguageSwitcher className="mb-2" />
      <MenuButton icon={theme === "dark" ? Sun : Moon} onClick={toggleTheme}>
        {t(theme === "dark" ? "light_mode" : "dark_mode")}
      </MenuButton>
      <a
        href="mailto:support@dallty.com"
        className="flex min-h-11 items-center gap-3 rounded-2xl px-3 font-medium hover:bg-secondary/70"
      >
        <LifeBuoy aria-hidden className="size-5" />
        {t("help")}
      </a>
      <Link
        to="/"
        className="flex min-h-11 items-center gap-3 rounded-2xl px-3 font-medium hover:bg-secondary/70"
      >
        <Store aria-hidden className="size-5" />
        {t("client_app")}
      </Link>
      <MenuButton icon={LogOut} onClick={signOut}>
        {tCommon("menu.sign_out")}
      </MenuButton>
    </div>
  );

  const tab = (item: NavItem) => {
    const active = isActive(item, pathname);
    return (
      <li key={item.to} className="min-w-12 flex-auto">
        <Link to={item.to} aria-current={active ? "page" : undefined} className={tabClass(active)}>
          <item.icon aria-hidden className="size-6" strokeWidth={active ? 2.4 : 1.8} />
          <span className="max-w-full truncate px-0.5">{label(item)}</span>
        </Link>
      </li>
    );
  };

  return (
    <div className="min-h-dvh bg-background">
      <aside className="fixed inset-y-0 start-0 z-(--z-nav) hidden w-64 flex-col border-e bg-card lg:flex">
        <Link to="/" className="px-6 pb-2 pt-6">
          <img
            src={wordmarkUrl}
            alt="Dallty"
            className="h-6 w-auto object-contain dark:brightness-0 dark:invert"
          />
        </Link>
        {!desk.isPlatformAdmin && (
          <div className="px-3 pt-4">
            <Button variant="lime" className="w-full" onClick={() => add()}>
              <Plus />
              {t("add_appointment")}
            </Button>
          </div>
        )}
        <nav aria-label={t("menu")} className="flex-1 overflow-y-auto px-3 pb-4">
          {menu()}
          {account}
        </nav>
      </aside>

      <div className="lg:ps-64">
        <header className="sticky top-0 z-(--z-sticky) border-b bg-background">
          <div className="mx-auto flex min-h-16 max-w-7xl items-center gap-2 px-4 sm:px-6">
            <div className="min-w-0 flex-1">
              <BusinessSwitcher />
            </div>
            {desk.isPlatformAdmin && (
              <button
                type="button"
                aria-label={tCommon("palette_go_to")}
                onClick={() => setPaletteOpen(true)}
                className="grid size-11 place-items-center rounded-full hover:bg-secondary"
              >
                <Search className="size-5" />
              </button>
            )}
            <NotificationCenter />
          </div>
        </header>

        <main className="mx-auto max-w-7xl px-4 pb-nav-safe pt-5 sm:px-6 lg:pb-12 lg:pt-8">
          {showTitle && <h1 className="text-h2 mb-5">{label(current)}</h1>}
          {children}
        </main>
      </div>

      <nav
        aria-label={t("menu")}
        className="pointer-events-none fixed inset-x-0 bottom-0 z-(--z-nav) px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:hidden"
      >
        <ul className="glass-chrome pointer-events-auto mx-auto flex max-w-md items-stretch rounded-4xl p-1">
          {tabs.slice(0, 2).map(tab)}
          {!desk.isPlatformAdmin && (
            <li className="min-w-12 flex-auto">
              <button
                type="button"
                onClick={() => add()}
                aria-label={t("add_appointment")}
                className="grid min-h-13 w-full place-items-center"
              >
                <span className="grid size-12 place-items-center rounded-full bg-lime text-lime-foreground">
                  <Plus aria-hidden className="size-7" strokeWidth={2.4} />
                </span>
              </button>
            </li>
          )}
          {tabs.slice(2).map(tab)}
          <li className="min-w-12 flex-auto">
            <button
              type="button"
              aria-expanded={moreOpen}
              onClick={() => setMoreOpen(true)}
              className={tabClass(moreOpen || !tabs.some((i) => isActive(i, pathname)))}
            >
              <Menu aria-hidden className="size-6" strokeWidth={1.8} />
              <span>{t("nav_more")}</span>
            </button>
          </li>
        </ul>
      </nav>

      <ResponsiveSheet open={moreOpen} onOpenChange={setMoreOpen} title={t("nav_more")}>
        <nav aria-label={t("nav_more")} className="-mx-1">
          {menu(tabs)}
          {account}
        </nav>
      </ResponsiveSheet>

      {desk.isPlatformAdmin && (
        <GlobalCommand open={paletteOpen} onOpenChange={setPaletteOpen} label={label} />
      )}
    </div>
  );
}

const tabClass = (active: boolean) =>
  cn(
    "flex min-h-13 w-full flex-col items-center justify-center gap-0.5 rounded-3xl text-xs transition-colors",
    active ? "font-semibold text-primary" : "font-medium text-muted-foreground",
  );

function MenuButton({
  icon: Icon,
  onClick,
  children,
}: {
  icon: LucideIcon;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-11 w-full items-center gap-3 rounded-2xl px-3 text-start font-medium hover:bg-secondary/70"
    >
      <Icon aria-hidden className="size-5" />
      {children}
    </button>
  );
}

/** The salon's name; a menu when the account runs more than one. */
function BusinessSwitcher() {
  const { t } = useTranslation("desk");
  const { business, businesses, setBusinessId } = useDesk();
  if (!business) return null;
  if (businesses.length < 2)
    return <p className="truncate text-lg font-semibold">{business.name}</p>;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={t("switch_salon")}
        className="-ms-3 flex min-h-11 max-w-full items-center gap-2 rounded-2xl px-3 text-lg font-semibold hover:bg-secondary"
      >
        <span className="truncate">{business.name}</span>
        <ChevronDown aria-hidden className="size-4 shrink-0" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-80 w-72 overflow-y-auto">
        {businesses.map((b) => (
          <DropdownMenuItem
            key={b.id}
            onSelect={() => setBusinessId(b.id)}
            className="min-h-11 justify-between"
          >
            <span className="truncate">{b.name}</span>
            {b.id === business.id && <Check className="size-4 shrink-0" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
