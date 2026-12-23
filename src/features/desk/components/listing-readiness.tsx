import { Link } from "@tanstack/react-router";
import { Check, ChevronRight } from "@/components/icons";

import { useTranslation } from "@/lib/i18n/hooks";
import { cn } from "@/lib/utils";

/** What is still missing before customers can book. Gone once everything is there. */
export function ListingReadiness({
  activeServices,
  activeStaff,
  linkedPairs,
  staffWithHours,
}: {
  activeServices: number;
  activeStaff: number;
  /** Active people linked to an active service. */
  linkedPairs: number;
  /** Active people with at least one weekly shift. */
  staffWithHours?: number;
}) {
  const { t } = useTranslation("desk");
  const steps = [
    { label: t("setup_services"), to: "/admin/services", ok: activeServices > 0 },
    { label: t("setup_team"), to: "/admin/staff", ok: activeStaff > 0 },
    { label: t("setup_links"), to: "/admin/staff", ok: linkedPairs > 0 },
    ...(staffWithHours === undefined
      ? []
      : [{ label: t("setup_hours"), to: "/admin/availability", ok: staffWithHours > 0 }]),
  ];
  if (steps.every((s) => s.ok)) return null;
  const next = steps.findIndex((s) => !s.ok);

  return (
    <section className="rounded-3xl bg-primary-surface p-5 text-primary-surface-foreground">
      <h2 className="text-h3">{t("setup_title")}</h2>
      <ol className="mt-3 space-y-2">
        {steps.map((s, i) => (
          <li key={s.label}>
            <Link
              to={s.to}
              className={cn(
                "press flex min-h-14 items-center gap-3 rounded-2xl px-4 text-lg font-semibold",
                i === next ? "bg-lime text-lime-foreground" : "bg-white/10",
              )}
            >
              <span className="grid size-7 shrink-0 place-items-center rounded-full border border-current text-base">
                {s.ok ? <Check className="size-4" weight="bold" /> : i + 1}
              </span>
              <span className={cn("flex-1", s.ok && "line-through opacity-70")}>{s.label}</span>
              {!s.ok && <ChevronRight className="size-5 shrink-0 rtl:rotate-180" />}
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}
