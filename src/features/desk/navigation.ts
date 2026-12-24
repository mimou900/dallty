import {
  ChartBar,
  Bell,
  Building,
  ShieldCheck,
  CalendarDays,
  Clipboard,
  Clock,
  CreditCard,
  Globe,
  HandCoins,
  Key,
  Dashboard,
  Link as Link2,
  Mail,
  Phone,
  Scissors,
  Search,
  Settings,
  Star,
  Store,
  Sun,
  Tag,
  Users,
  UserCog,
  Wallet,
} from "@/components/icons";

import type { NamespaceKeyMap } from "@/lib/i18n/keys.gen";

export type ShellNamespace =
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

export type NavItem = {
  to: string;
  namespace: ShellNamespace;
  labelKey: string;
  icon: typeof Dashboard;
  exact?: boolean;
  /** What the page is for, in a few words. */
  about?: Extract<NamespaceKeyMap["desk"], `about_${string}`>;
  /** Rendered as a disabled "Coming soon" row. */
  soon?: boolean;
};

export type NavSection = { labelKey: string; items: NavItem[] };

/** Owner / manager back-office, grouped by the way a business actually runs. */
export const ADMIN_SECTIONS: NavSection[] = [
  {
    labelKey: "section_today",
    items: [
      {
        to: "/admin",
        about: "about_today",
        namespace: "desk",
        labelKey: "today",
        icon: Sun,
        exact: true,
      },
      {
        to: "/admin/calendar",
        about: "about_calendar",
        namespace: "booking",
        labelKey: "nav_calendar",
        icon: CalendarDays,
      },
      {
        to: "/admin/appointments",
        about: "about_bookings",
        namespace: "desk",
        labelKey: "nav_bookings",
        icon: Clipboard,
      },
      {
        to: "/admin/confirmations",
        about: "about_calls",
        namespace: "desk",
        labelKey: "nav_calls",
        icon: Phone,
      },
    ],
  },
  {
    labelKey: "section_business",
    items: [
      {
        to: "/admin/customers",
        about: "about_clients",
        namespace: "desk",
        labelKey: "nav_clients",
        icon: Users,
      },
      {
        to: "/admin/services",
        about: "about_services",
        namespace: "desk",
        labelKey: "nav_services",
        icon: Scissors,
      },
      {
        to: "/admin/staff",
        about: "about_team",
        namespace: "desk",
        labelKey: "nav_team",
        icon: UserCog,
      },
      {
        to: "/admin/availability",
        about: "about_hours",
        namespace: "desk",
        labelKey: "nav_hours",
        icon: Clock,
      },
      {
        to: "/admin/coupons",
        about: "about_coupons",
        namespace: "desk",
        labelKey: "nav_coupons",
        icon: Tag,
      },
      {
        to: "/admin/reviews",
        about: "about_reviews",
        namespace: "reviews",
        labelKey: "nav_reviews",
        icon: Star,
      },
    ],
  },
  {
    labelKey: "section_finance",
    items: [
      {
        to: "/admin/payments",
        about: "about_payments",
        namespace: "payments",
        labelKey: "nav_payments",
        icon: Wallet,
      },
      {
        to: "/admin/reports",
        about: "about_money",
        namespace: "desk",
        labelKey: "nav_money",
        icon: ChartBar,
      },
      {
        to: "/admin/team-money",
        about: "about_team_money",
        namespace: "desk",
        labelKey: "nav_team_money",
        icon: HandCoins,
      },
      {
        to: "/admin/billing",
        about: "about_plan",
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
        about: "about_notifications",
        namespace: "common",
        labelKey: "menu.notifications",
        icon: Bell,
      },
      {
        to: "/admin/settings",
        about: "about_settings",
        namespace: "desk",
        labelKey: "nav_settings",
        icon: Settings,
      },
      {
        to: "/admin/marketplace",
        about: "about_page",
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
        about: "about_today",
        namespace: "desk",
        labelKey: "today",
        icon: Sun,
      },
      {
        to: "/admin/calendar",
        about: "about_calendar",
        namespace: "booking",
        labelKey: "nav_my_calendar",
        icon: CalendarDays,
      },
      {
        to: "/admin/availability",
        about: "about_hours",
        namespace: "desk",
        labelKey: "nav_my_hours",
        icon: Clock,
      },
    ],
  },
  {
    labelKey: "section_feedback",
    items: [
      {
        to: "/admin/my-salons",
        about: "about_my_salons",
        namespace: "desk",
        labelKey: "nav_my_salons",
        icon: Store,
      },
      {
        to: "/admin/coupons",
        about: "about_coupons",
        namespace: "desk",
        labelKey: "nav_coupons",
        icon: Tag,
      },
      {
        to: "/admin/reviews",
        about: "about_reviews",
        namespace: "reviews",
        labelKey: "nav_reviews",
        icon: Star,
      },
    ],
  },
];

/** Pages laid out in one narrow column; their title lines up with it. */
export const NARROW = [
  "/admin/availability",
  "/admin/coupons",
  "/admin/customers",
  "/admin/my-salons",
  "/admin/payments",
  "/admin/appointments",
  "/admin/confirmations",
  "/admin/reviews",
  "/admin/notifications",
  "/admin/reports",
  "/admin/team-money",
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
    icon: ChartBar,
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
    icon: Building,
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
    icon: Tag,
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
    icon: Key,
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
