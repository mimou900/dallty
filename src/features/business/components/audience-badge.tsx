import { Man, Woman } from "@/components/icons";
import type { Audience } from "@/features/business/audience";
import { useTranslation } from "@/lib/i18n/hooks";
import { cn } from "@/lib/utils";

const LOOK: Record<Audience, string> = {
  women: "bg-pink text-pink-foreground",
  men: "bg-primary text-primary-foreground",
  both: "border bg-card text-foreground",
};

/** Women, men or both, said in words. The colour only helps. Nothing when we do not know. */
export function AudienceBadge({
  audience,
  className,
}: {
  audience: Audience | null;
  className?: string;
}) {
  const { t } = useTranslation("marketplace");
  if (!audience) return null;
  return (
    <span
      className={cn(
        "inline-flex w-fit shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-sm font-semibold leading-5",
        LOOK[audience],
        className,
      )}
    >
      {audience !== "men" && <Woman aria-hidden className="size-4" />}
      {audience !== "women" && <Man aria-hidden className="size-4" />}
      {t(`who_${audience}`)}
    </span>
  );
}
