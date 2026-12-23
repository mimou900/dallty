import { type ReactNode } from "react";
import { ChevronDown, type Icon } from "@/components/icons";
import { IconTile } from "@/components/shared/tiles";

/** One thing you can change, closed until you want it. */
export function Fold({
  icon,
  title,
  children,
}: {
  icon: Icon;
  title: string;
  children: ReactNode;
}) {
  return (
    <details className="group rounded-4xl border border-border/60 bg-card shadow-elevation-low">
      <summary className="flex min-h-16 cursor-pointer list-none items-center gap-3 rounded-4xl p-4 font-semibold sm:px-6 [&::-webkit-details-marker]:hidden">
        <IconTile icon={icon} />
        <span className="flex-1">{title}</span>
        <ChevronDown
          aria-hidden
          className="size-5 text-muted-foreground transition-transform group-open:rotate-180"
        />
      </summary>
      <div className="px-4 pb-5 sm:px-6">{children}</div>
    </details>
  );
}
