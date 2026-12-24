import { BadgeCheck, CalendarX, Heart, Sparkles, Star, UserX, type Icon } from "@/components/icons";
import type { ClientTag } from "@/features/desk/client-book";
import { useTranslation } from "@/lib/i18n/hooks";
import type { NamespaceKeyMap } from "@/lib/i18n/keys.gen";
import { cn } from "@/lib/utils";

const LOOK: Record<
  ClientTag | "paid",
  { icon: Icon; tone: string; label: NamespaceKeyMap["desk"] }
> = {
  paid: { icon: BadgeCheck, tone: "bg-primary text-primary-foreground", label: "tag_paid" },
  new: { icon: Sparkles, tone: "bg-lime text-lime-foreground", label: "tag_new" },
  regular: { icon: Star, tone: "bg-primary-surface text-primary", label: "tag_regular" },
  loyal: { icon: Heart, tone: "bg-primary-surface text-primary", label: "tag_loyal" },
  absent: { icon: UserX, tone: "bg-destructive/12 text-destructive", label: "tag_absent" },
  cancels: { icon: CalendarX, tone: "bg-wait text-wait-foreground", label: "tag_cancels" },
};

/** Who this is, at a glance: already paid, new, a regular, often absent. */
export function ClientTags({
  tags,
  paid = false,
  className,
}: {
  tags: ClientTag[];
  /** This appointment is paid: they come first. */
  paid?: boolean;
  className?: string;
}) {
  const { t } = useTranslation("desk");
  const all = paid ? (["paid", ...tags] as const) : tags;
  if (!all.length) return null;
  return (
    <span className={cn("flex flex-wrap gap-1.5", className)}>
      {all.map((tag) => {
        const { icon: Glyph, tone, label } = LOOK[tag];
        return (
          <span
            key={tag}
            className={cn(
              "inline-flex items-center gap-1 rounded-full py-0.5 pe-2.5 ps-2 text-sm font-semibold",
              tone,
            )}
          >
            <Glyph aria-hidden className="size-4" />
            {t(label)}
          </span>
        );
      })}
    </span>
  );
}
