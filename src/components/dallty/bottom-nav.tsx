import { Link, useRouterState } from "@tanstack/react-router";
import { Bookmark, Calendar, Home, Search, User } from "lucide-react";

import { useAuth } from "@/hooks/use-auth";
import { landingForRoles } from "@/lib/post-login";

const baseItems = [
  { to: "/", icon: Home },
  { to: "/search", icon: Search },
  { to: "/bookings", icon: Calendar },
  { to: "/favorites", icon: Bookmark },
  { to: "/profile", icon: User },
] as const;

/** Site-wide bottom nav. Same size and labels at all times, so a thumb always
 *  finds the same target. */
export function BottomNav({ tabs }: { tabs: string[] }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { roles } = useAuth();
  const home = landingForRoles(roles);
  // Business accounts jump to their dashboard instead of the customer bookings list.
  const items = baseItems.map((item) => (item.to === "/bookings" ? { ...item, to: home } : item));

  return (
    <nav
      aria-label="Main"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-(--z-nav) px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:hidden"
    >
      <ul className="glass-chrome pointer-events-auto mx-auto flex max-w-md items-stretch rounded-4xl p-1">
        {tabs.map((tab, i) => {
          const item = items[i] ?? items[0];
          const Icon = item.icon;
          const active =
            i === 0 ? pathname === "/" : pathname.startsWith(item.to) && item.to !== "/";
          return (
            <li key={tab} className="min-w-0 flex-auto basis-14">
              <Link
                to={item.to}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-13 w-full flex-col items-center justify-center gap-0.5 rounded-3xl text-xs transition-colors ${
                  active ? "font-bold text-foreground" : "font-medium text-muted-foreground"
                }`}
              >
                <Icon
                  aria-hidden
                  className={`size-6 ${active ? "fill-pink" : ""}`}
                  strokeWidth={active ? 2.2 : 1.8}
                />
                <span className="max-w-full truncate px-0.5">{tab}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
