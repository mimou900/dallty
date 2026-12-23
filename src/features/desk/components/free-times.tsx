import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { startOfDay } from "date-fns";

import { DayTime } from "@/features/desk/components/add-booking";
import { DayStrip } from "@/features/desk/components/day-strip";
import { Choice } from "@/features/desk/components/form-parts";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { getAvailableSlots } from "@/features/business/api/business-detail.functions";
import { dayKey, useDeskDate } from "@/features/desk/desk-date";
import { useTranslation } from "@/lib/i18n/hooks";

/** Tap a day, tap a free time. Any other time can still be written by hand. */
export function FreeTimes({
  staffId,
  serviceId,
  from,
  value,
  onChange,
}: {
  staffId: string;
  serviceId: string;
  /** The current appointment, where the days open. */
  from: Date;
  value: Date | null;
  onChange: (value: Date | null) => void;
}) {
  const { t } = useTranslation("desk");
  const show = useDeskDate();
  const [day, setDay] = useState(() => {
    const today = startOfDay(new Date());
    return from > today ? startOfDay(from) : today;
  });
  const [byHand, setByHand] = useState(false);
  const key = dayKey(day);

  const branch = useQuery({
    queryKey: ["staff-main-branch", staffId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("staff_branches")
        .select("branch_id")
        .eq("staff_id", staffId)
        .eq("is_primary", true)
        .single();
      if (error) throw error;
      return data.branch_id;
    },
  });
  const slots = useQuery({
    queryKey: ["slots", staffId, branch.data, serviceId, key],
    enabled: Boolean(branch.data),
    queryFn: () =>
      getAvailableSlots({ data: { staffId, branchId: branch.data!, serviceId, day: key } }),
  });
  const free = (slots.data ?? []).filter((s) => s.available).map((s) => new Date(s.slot));

  if (byHand)
    return (
      <DayTime
        day={key}
        time={value ? show.time(value) : ""}
        onDay={(v) => {
          if (!v) return;
          setDay(new Date(`${v}T00:00:00`));
          if (value) onChange(new Date(`${v}T${show.time(value)}:00`));
        }}
        onTime={(v) => onChange(new Date(`${key}T${v}:00`))}
      />
    );

  return (
    <div className="space-y-4">
      <DayStrip
        day={day}
        futureOnly
        onChange={(d) => {
          setDay(d);
          onChange(null);
        }}
      />
      {branch.isLoading || slots.isLoading ? (
        <div className="h-28 animate-pulse rounded-2xl bg-muted" />
      ) : free.length ? (
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {free.map((s) => (
            <Choice
              key={+s}
              on={+s === +(value ?? 0)}
              onClick={() => onChange(s)}
              className="justify-center text-lg tabular-nums"
            >
              {show.time(s)}
            </Choice>
          ))}
        </div>
      ) : (
        <p className="py-4 text-center text-lg">{t("no_free")}</p>
      )}
      <Button
        variant="link"
        className="px-0 text-base"
        onClick={() => {
          onChange(null);
          setByHand(true);
        }}
      >
        {t("later")}
      </Button>
    </div>
  );
}
