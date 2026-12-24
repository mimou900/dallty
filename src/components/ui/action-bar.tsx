import { type ReactNode } from "react";

import { useKeyboard } from "@/lib/use-keyboard";
import { cn } from "@/lib/utils";

/**
 * The main button of a screen, always in sight at the bottom, whatever the length of the page.
 * Last child of the form or list it belongs to.
 *
 * While someone types, the tab bar is gone. On Android the bar sits right above the keyboard. An
 * iPhone draws its keyboard over the page and tells about it late, so anything that follows it
 * jumps: there the bar waits under the last field and is back in its place once typing is done.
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
  const keyboard = useKeyboard();
  return (
    <div
      data-action-bar={keyboard}
      className={cn(
        "z-10 -mx-4 space-y-2 border-t bg-background px-4 pt-3",
        keyboard === "over" ? "mt-2 pb-3" : "sticky mt-auto",
        keyboard === "above" && "bottom-0 pb-3",
        keyboard === "closed" &&
          (aboveTabs
            ? "bottom-[calc(3.8rem+max(0.5rem,env(safe-area-inset-bottom)))] pb-3 lg:bottom-0"
            : "bottom-0 pb-[max(0.75rem,env(safe-area-inset-bottom))]"),
        className,
      )}
    >
      {children}
    </div>
  );
}
