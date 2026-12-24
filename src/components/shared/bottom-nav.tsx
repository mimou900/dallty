import { useEffect } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { useKeyboard } from "@/lib/use-keyboard";
import { Calendar, Heart, Home, Search, User } from "@/components/icons";

const items = [
  { to: "/", icon: Home },
  { to: "/search", icon: Search },
  { to: "/bookings", icon: Calendar },
  { to: "/favorites", icon: Heart },
  { to: "/profile", icon: User },
] as const;

/** Less than this is a finger resting on the screen, not a scroll. */
const MOVE = 8;

/**
 * Reading down makes the bar small, going back up brings it back, like Instagram. It is said on
 * <html> (`data-nav="small"`), so nothing renders again while scrolling, and what floats above
 * the bar can follow it (`--nav-drop` in styles.css).
 */
function useSmallOnScroll(pathname: string) {
  useEffect(() => {
    const root = document.documentElement;
    const position = () =>
      // iPhones scroll past both ends and bounce back: that is not a change of direction.
      Math.min(Math.max(window.scrollY, 0), root.scrollHeight - window.innerHeight);
    let last = position();
    const onScroll = () => {
      const now = position();
      if (Math.abs(now - last) < MOVE) return;
      if (now > last && now > 48) root.dataset.nav = "small";
      else delete root.dataset.nav;
      last = now;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      delete root.dataset.nav;
    };
  }, [pathname]);
}

/** Site-wide bottom nav. Five equal places in the same order, small or not. */
export function BottomNav({ tabs }: { tabs: string[] }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  useSmallOnScroll(pathname);
  const typing = useKeyboard() !== "closed";

  return (
    <nav
      aria-label="Main"
      hidden={typing}
      className="pointer-events-none fixed inset-x-0 bottom-0 z-(--z-nav) px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:hidden"
    >
      <ul className="nav-bar glass-chrome pointer-events-auto mx-auto flex items-stretch rounded-4xl">
        {tabs.map((tab, i) => {
          const item = items[i] ?? items[0];
          const Icon = item.icon;
          const active =
            i === 0 ? pathname === "/" : pathname.startsWith(item.to) && item.to !== "/";
          return (
            <li key={tab} className="min-w-0 flex-1">
              <Link
                to={item.to}
                aria-current={active ? "page" : undefined}
                className={`nav-item flex w-full flex-col items-center justify-center rounded-3xl text-xs ${
                  active ? "font-bold text-primary" : "font-medium text-muted-foreground"
                }`}
              >
                <Icon
                  aria-hidden
                  className="nav-icon size-6.5 shrink-0"
                  weight={active ? "fill" : "regular"}
                />
                <span className="nav-label max-w-full truncate px-0.5">{tab}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
