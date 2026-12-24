import { useEffect, useState, type ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * The main button of a screen, always in sight at the bottom, whatever the length of the page.
 * Last child of the form or list it belongs to. Phones draw their keyboard over the page, so the
 * bar moves up with it.
 */
export function ActionBar({
  children,
  aboveTabs = false,
  className,
}: {
  children: ReactNode;
  /** On salon pages, where the tab bar takes the bottom of the phone. */
  aboveTabs?: boolean;
  className?: string;
}) {
  const keyboard = useKeyboardHeight();
  return (
    <div
      data-action-bar
      style={keyboard ? { bottom: keyboard } : undefined}
      className={cn(
        "sticky z-10 -mx-4 mt-auto space-y-2 border-t bg-background px-4 pt-3",
        aboveTabs
          ? "bottom-[calc(3.8rem+max(0.5rem,env(safe-area-inset-bottom)))] pb-3 lg:bottom-0"
          : "bottom-0 pb-[max(0.75rem,env(safe-area-inset-bottom))]",
        className,
      )}
    >
      {children}
    </div>
  );
}

function useKeyboardHeight() {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const view = window.visualViewport;
    if (!view) return;
    const measure = () => {
      // Zoomed in with two fingers looks the same as a keyboard: leave the bar alone then.
      const hidden = view.scale > 1.01 ? 0 : window.innerHeight - view.height - view.offsetTop;
      setHeight(hidden > 120 ? Math.round(hidden) : 0);
    };
    view.addEventListener("resize", measure);
    view.addEventListener("scroll", measure);
    return () => {
      view.removeEventListener("resize", measure);
      view.removeEventListener("scroll", measure);
    };
  }, []);
  return height;
}
