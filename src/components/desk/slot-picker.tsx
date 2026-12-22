import { useState } from "react";
import { addDays, format, isSameDay, startOfDay } from "date-fns";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";

import { Button } from "@/components/ui/button";
import { DayStrip, TimeSelect } from "@/components/desk/desk-ui";
import { useDateFormat } from "@/hooks/use-date-format";
import { supabase } from "@/integrations/supabase/client";
import { getAvailableSlots } from "@/lib/business-detail.functions";
import { useTranslation } from "@/lib/i18n/hooks";
import { cn } from "@/lib/utils";

/** The branch a specialist works at (their main one). */
export function useStaffBranch(staffId: string | null) {
  return useQuery({
    queryKey: ["desk-staff-branch", staffId],
    enabled: Boolean(staffId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("staff_branches")
        .select("branch_id")
        .eq("staff_id", staffId!)
        .order("is_primary", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data?.branch_id ?? null;
    },
  });
}

/** A day, then a free time. Professionals can also type a time outside their normal
 *  hours: it is their book. */
export function SlotPicker({
  staffId,
  branchId,
  serviceId,
  value,
  onChange,
  allowNow = false,
}: {
  staffId: string;
  branchId: string;
  serviceId: string;
  value: Date | null;
  onChange: (value: Date | null) => void;
  allowNow?: boolean;
}) {
  const { t } = useTranslation("desk");
  const fd = useDateFormat();
  const [day, setDay] = useState(() => startOfDay(value ?? new Date()));
  const [custom, setCustom] = useState(false);
  const fetchSlots = useServerFn(getAvailableSlots);
  const dayKey = format(day, "yyyy-MM-dd");
  const slotsQuery = useQuery({
    queryKey: ["slots", staffId, branchId, serviceId, dayKey],
    queryFn: () => fetchSlots({ data: { staffId, branchId, serviceId, day: dayKey } }),
  });
  const free = (slotsQuery.data ?? []).filter((s) => s.available).map((s) => new Date(s.slot));
  const parts = [
    { label: t("morning"), slots: free.filter((s) => s.getHours() < 12) },
    { label: t("afternoon"), slots: free.filter((s) => s.getHours() >= 12 && s.getHours() < 17) },
    { label: t("evening"), slots: free.filter((s) => s.getHours() >= 17) },
  ].filter((p) => p.slots.length);
  const isToday = isSameDay(day, new Date());

  const pickDay = (next: Date) => {
    setDay(next);
    if (custom && value) {
      const moved = new Date(next);
      moved.setHours(value.getHours(), value.getMinutes(), 0, 0);
      onChange(moved);
    } else onChange(null);
  };

  return (
    <div className="space-y-5">
      <DayStrip day={day} onChange={pickDay} />
      <p className="font-semibold first-letter:uppercase">{fd(day, "EEEE d MMMM")}</p>

      {custom ? (
        <div className="space-y-3">
          <TimeSelect
            id="desk-custom-time"
            label={t("time")}
            value={value ? format(value, "HH:mm") : "10:00"}
            onChange={(v) => {
              const [h, m] = v.split(":").map(Number);
              const next = new Date(day);
              next.setHours(h, m, 0, 0);
              onChange(next);
            }}
          />
          <Button
            variant="link"
            className="px-0"
            onClick={() => (setCustom(false), onChange(null))}
          >
            {t("show_free_times")}
          </Button>
        </div>
      ) : slotsQuery.isLoading ? (
        <div aria-hidden className="grid grid-cols-4 gap-2">
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className="h-11 animate-pulse rounded-2xl bg-muted" />
          ))}
        </div>
      ) : (
        <>
          {allowNow && isToday && (
            <Button
              variant="outline"
              className="w-full"
              onClick={() => {
                const now = new Date();
                now.setSeconds(0, 0);
                onChange(now);
              }}
            >
              {t("starts_now")}
            </Button>
          )}
          {parts.map((part) => (
            <div key={part.label}>
              <p className="mb-2 text-sm text-muted-foreground">{part.label}</p>
              <div className="grid grid-cols-4 gap-2 sm:grid-cols-5">
                {part.slots.map((s) => {
                  const on = value?.getTime() === s.getTime();
                  return (
                    <button
                      key={+s}
                      type="button"
                      aria-pressed={on}
                      onClick={() => onChange(s)}
                      className={cn(
                        "min-h-11 rounded-2xl border font-medium tabular-nums transition-colors",
                        on
                          ? "border-primary bg-primary text-primary-foreground"
                          : "bg-card hover:border-primary",
                      )}
                    >
                      {fd(s, "HH:mm")}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
          {!parts.length && (
            <div className="rounded-2xl bg-secondary p-4">
              <p>{t("no_free_times")}</p>
              <Button variant="link" className="px-0" onClick={() => pickDay(addDays(day, 1))}>
                {t("next_day")}
              </Button>
            </div>
          )}
          <Button
            variant="link"
            className="px-0"
            onClick={() => {
              const next = new Date(day);
              next.setHours(value?.getHours() ?? 10, value?.getMinutes() ?? 0, 0, 0);
              setCustom(true);
              onChange(next);
            }}
          >
            {t("other_time")}
          </Button>
        </>
      )}
    </div>
  );
}
