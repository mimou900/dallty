import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Check, ChevronRight } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import {
  useManagedServices,
  useManagedStaff,
  useStaffSchedules,
  useStaffServices,
} from "@/lib/admin";
import { useDesk } from "@/lib/desk";
import { useTranslation } from "@/lib/i18n/hooks";

/** What is still missing before clients can find the salon. Gone once it is online. */
export function SetupChecklist() {
  const { t } = useTranslation("desk");
  const { business } = useDesk();
  const ids = business ? [business.id] : [];
  const services = useManagedServices(ids);
  const staff = useManagedStaff(ids);
  const links = useStaffServices(ids);
  const activeStaff = (staff.data ?? []).filter((s) => s.is_active).map((s) => s.id);
  const schedules = useStaffSchedules(activeStaff);
  const status = useQuery({
    queryKey: ["desk-marketplace", business?.id],
    enabled: Boolean(business),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("businesses")
        .select("marketplace_status")
        .eq("id", business!.id)
        .maybeSingle();
      if (error) throw error;
      return data?.marketplace_status ?? "draft";
    },
  });

  if (!business || !status.data || status.data === "approved") return null;
  if (services.isPending || staff.isPending) return null;
  const activeServices = new Set((services.data ?? []).filter((s) => s.is_active).map((s) => s.id));
  const steps = [
    { to: "/admin/services", label: t("setup_service"), done: activeServices.size > 0 },
    { to: "/admin/staff", label: t("setup_staff"), done: activeStaff.length > 0 },
    {
      to: "/admin/staff",
      label: t("setup_link"),
      done: (links.data ?? []).some(
        (l) => activeStaff.includes(l.staff_id) && activeServices.has(l.service_id),
      ),
    },
    {
      to: "/admin/availability",
      label: t("setup_hours"),
      done: (schedules.data ?? []).length > 0,
    },
  ] as const;
  const missing = steps.filter((s) => !s.done);
  const message =
    status.data === "pending_review"
      ? t("listing_pending")
      : status.data === "rejected"
        ? t("listing_rejected")
        : status.data === "hidden"
          ? t("listing_hidden")
          : t("listing_draft");

  return (
    <section className="mb-8 rounded-3xl border bg-card p-4 sm:p-5">
      <h2 className="text-h3">{message}</h2>
      <p className="mt-1 text-muted-foreground">
        {missing.length ? t("setup_help") : t("setup_ready")}
      </p>
      <ul className="mt-3 divide-y">
        {steps.map((s) => (
          <li key={s.label}>
            <Link to={s.to} className="flex min-h-12 items-center gap-3">
              <span
                aria-hidden
                className={
                  s.done
                    ? "grid size-6 place-items-center rounded-full bg-primary text-primary-foreground"
                    : "size-6 rounded-full border-2"
                }
              >
                {s.done && <Check className="size-4" strokeWidth={3} />}
              </span>
              <span className={s.done ? "flex-1 text-muted-foreground" : "flex-1 font-medium"}>
                {s.label}
              </span>
              {!s.done && <ChevronRight aria-hidden className="size-4 rtl:rotate-180" />}
            </Link>
          </li>
        ))}
        {!missing.length && (
          <li>
            <Link to="/admin/marketplace" className="flex min-h-12 items-center gap-3 font-medium">
              <span className="flex-1">{t("nav_listing")}</span>
              <ChevronRight aria-hidden className="size-4 rtl:rotate-180" />
            </Link>
          </li>
        )}
      </ul>
    </section>
  );
}
