import {
  createContext,
  useContext,
  useMemo,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { PhoneField, type PhoneFieldValue } from "@/components/dallty/phone-field";
import { Button } from "@/components/ui/button";
import { ResponsiveSheet } from "@/components/ui/responsive-sheet";
import {
  money,
  useActiveBusiness,
  useActiveCurrency,
  useManagedBranches,
  useManagedServices,
  useManagedStaff,
  useMyStaffRecord,
  useStaffServices,
} from "@/lib/admin";
import { createWalkInBooking } from "@/lib/booking-engine.functions";
import { listBusinessCustomers } from "@/lib/business-crm.functions";
import { dayKey, HALF_HOURS } from "@/lib/desk-date";
import { useTranslation } from "@/lib/i18n/hooks";
import type { NamespaceKeyMap } from "@/lib/i18n/keys.gen";
import { guessCountryCode, isValidNational, splitE164, toE164 } from "@/lib/phone";
import { getCountryByCode, getDefaultCountry } from "@/lib/reference-data";
import { listMyAppointments } from "@/lib/staff-desk.functions";
import { cn } from "@/lib/utils";

type DeskKey = NamespaceKeyMap["desk"];

const AddBookingContext = createContext<() => void>(() => {});

/** Opens the one "add an appointment" form from anywhere on the salon side. */
export const useAddBooking = () => useContext(AddBookingContext);

export function AddBookingProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const { t } = useTranslation("desk");
  return (
    <AddBookingContext.Provider value={() => setOpen(true)}>
      {children}
      <ResponsiveSheet open={open} onOpenChange={setOpen} title={t("add")} tall>
        <AddBookingForm onDone={() => setOpen(false)} />
      </ResponsiveSheet>
    </AddBookingContext.Provider>
  );
}

/** A row of big choices where one or several can be on. */
function Choice({
  on,
  onClick,
  children,
  className,
}: {
  on: boolean;
  onClick: () => void;
  children: ReactNode;
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "press flex min-h-13 items-center gap-2 rounded-2xl border px-4 text-start font-semibold",
        on ? "border-primary bg-primary text-primary-foreground" : "bg-card",
        className,
      )}
    >
      {children}
    </button>
  );
}

function AddBookingForm({ onDone }: { onDone: () => void }) {
  const { t } = useTranslation("desk");
  const queryClient = useQueryClient();
  const currency = useActiveCurrency();
  const { businessId } = useActiveBusiness();
  const { isStaffOnly, staffId: myStaffId } = useMyStaffRecord();
  const ids = useMemo(() => (businessId ? [businessId] : []), [businessId]);

  const services = useManagedServices(ids);
  const links = useStaffServices(ids);
  const team = (useManagedStaff(ids).data ?? []).filter((s) => s.is_active);
  const branches = useManagedBranches(ids).data ?? [];

  const [serviceIds, setServiceIds] = useState<string[]>([]);
  const [staffId, setStaffId] = useState<string | null>(null);
  const [branchId, setBranchId] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState<PhoneFieldValue>(() => ({
    countryCode: guessCountryCode(),
    national: "",
  }));
  const [customerId, setCustomerId] = useState<string | null>(null);
  const [now, setNow] = useState(true);
  const [day, setDay] = useState(() => dayKey(new Date()));
  const [time, setTime] = useState("");
  const [problem, setProblem] = useState<DeskKey | null>(null);

  // Someone who already came: tap the name instead of typing the number again.
  const known = useQuery({
    queryKey: ["add-booking-clients", businessId, isStaffOnly],
    enabled: Boolean(businessId),
    queryFn: async () =>
      isStaffOnly
        ? (await listMyAppointments()).customers
        : (await listBusinessCustomers({ data: { businessId: businessId! } })).map((c) => ({
            id: c.id,
            name: c.fullName,
            phone: c.phone || null,
          })),
  });
  const typed = name.trim().toLowerCase();
  const matches =
    typed.length >= 2 && !customerId
      ? (known.data ?? []).filter((c) => c.name.toLowerCase().includes(typed)).slice(0, 4)
      : [];

  // Only what the chosen person can really do.
  const doer = isStaffOnly ? myStaffId : (staffId ?? (team.length === 1 ? team[0].id : null));
  const offered = (services.data ?? []).filter(
    (s) =>
      s.is_active &&
      (links.data ?? []).some((l) => l.service_id === s.id && (!doer || l.staff_id === doer)),
  );
  const capable = team.filter((member) =>
    serviceIds.every((id) =>
      (links.data ?? []).some((l) => l.staff_id === member.id && l.service_id === id),
    ),
  );

  const create = useMutation({
    mutationFn: () => {
      const dial = (getCountryByCode(phone.countryCode) ?? getDefaultCountry()).calling_code;
      return createWalkInBooking({
        data: {
          businessId: businessId!,
          branchId: branchId || undefined,
          serviceIds,
          staffId: doer,
          startsAt: now ? undefined : new Date(`${day}T${time}:00`).toISOString(),
          ...(customerId
            ? { customerId }
            : { customerName: name.trim(), customerPhone: toE164(dial, phone.national) }),
        },
      });
    },
    onSuccess: () => {
      toast.success(t("added"));
      for (const key of ["admin-bookings", "staff-desk", "admin-confirmations"])
        void queryClient.invalidateQueries({ queryKey: [key] });
      onDone();
    },
    onError: (err) =>
      setProblem(
        /UNAVAILABLE|NO_ELIGIBLE/.test(err instanceof Error ? err.message : "") ? "taken" : "error",
      ),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    const dial = (getCountryByCode(phone.countryCode) ?? getDefaultCountry()).calling_code;
    const missing: DeskKey | null = !serviceIds.length
      ? "need_service"
      : !name.trim()
        ? "need_name"
        : !customerId && !isValidNational(dial, phone.national)
          ? "need_phone"
          : !now && !(day && time)
            ? "need_time"
            : null;
    setProblem(missing);
    if (!missing) create.mutate();
  }

  const loading = services.isLoading || links.isLoading;
  const total = offered
    .filter((s) => serviceIds.includes(s.id))
    .reduce((sum, s) => sum + Number(s.discount_price ?? s.price), 0);

  return (
    <form noValidate onSubmit={submit} className="space-y-7 pb-4">
      <fieldset>
        <legend className="mb-2 text-lg font-semibold">{t("which_service")}</legend>
        {loading ? (
          <div className="h-28 animate-pulse rounded-2xl bg-muted" />
        ) : offered.length ? (
          <div className="grid gap-2">
            {offered.map((s) => {
              const on = serviceIds.includes(s.id);
              return (
                <Choice
                  key={s.id}
                  on={on}
                  onClick={() =>
                    setServiceIds(on ? serviceIds.filter((x) => x !== s.id) : [...serviceIds, s.id])
                  }
                >
                  <span className="min-w-0 flex-1">{s.name}</span>
                  <span className="shrink-0 font-normal">
                    {money(s.discount_price ?? s.price, currency)}
                  </span>
                  {on && <Check className="size-5 shrink-0" />}
                </Choice>
              );
            })}
          </div>
        ) : (
          <p>{t(isStaffOnly ? "no_services_pro" : "no_services")}</p>
        )}
      </fieldset>

      {!isStaffOnly && team.length > 1 && (
        <fieldset>
          <legend className="mb-2 text-lg font-semibold">{t("with_who")}</legend>
          <div className="flex flex-wrap gap-2">
            <Choice on={!staffId} onClick={() => setStaffId(null)}>
              {t("anyone")}
            </Choice>
            {capable.map((s) => (
              <Choice key={s.id} on={staffId === s.id} onClick={() => setStaffId(s.id)}>
                {s.full_name}
              </Choice>
            ))}
          </div>
        </fieldset>
      )}

      {!isStaffOnly && branches.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {branches.map((b) => (
            <Choice
              key={b.id}
              on={branchId ? branchId === b.id : b.is_main}
              onClick={() => setBranchId(b.id)}
            >
              {b.name}
            </Choice>
          ))}
        </div>
      )}

      <div className="space-y-4">
        <div>
          <label htmlFor="add-name" className="mb-2 block text-lg font-semibold">
            {t("who")}
          </label>
          <input
            id="add-name"
            autoComplete="off"
            maxLength={120}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setCustomerId(null);
            }}
            className="field h-14 text-lg"
          />
          {matches.length > 0 && (
            <div className="mt-2 grid gap-2">
              {matches.map((c) => (
                <Choice
                  key={c.id}
                  on={false}
                  onClick={() => {
                    setName(c.name);
                    setCustomerId(c.id);
                    if (c.phone) setPhone(splitE164(c.phone));
                  }}
                >
                  <span className="min-w-0 flex-1 truncate">{c.name}</span>
                  <bdi dir="ltr" className="font-normal">
                    {c.phone}
                  </bdi>
                </Choice>
              ))}
            </div>
          )}
        </div>
        {!customerId && (
          <PhoneField
            id="add-phone"
            large
            value={phone}
            onChange={setPhone}
            label={t("phone")}
            hint=""
          />
        )}
      </div>

      <fieldset>
        <legend className="mb-2 text-lg font-semibold">{t("when")}</legend>
        <div className="grid grid-cols-2 gap-2">
          <Choice on={now} onClick={() => setNow(true)} className="justify-center">
            {t("now")}
          </Choice>
          <Choice on={!now} onClick={() => setNow(false)} className="justify-center">
            {t("later")}
          </Choice>
        </div>
        {!now && <DayTime day={day} time={time} onDay={setDay} onTime={setTime} className="mt-3" />}
      </fieldset>

      <div className="space-y-3">
        <p role="alert" className="font-semibold text-destructive empty:hidden">
          {problem && t(problem)}
        </p>
        <Button
          type="submit"
          variant="lime"
          size="lg"
          className="w-full"
          disabled={create.isPending || !businessId}
        >
          {create.isPending && <Loader2 className="animate-spin" />}
          {t("add_short")}
          {total > 0 && ` · ${money(total, currency)}`}
        </Button>
      </div>
    </form>
  );
}

/** Day and hour side by side, with the phone's own pickers. */
export function DayTime({
  day,
  time,
  onDay,
  onTime,
  className,
}: {
  day: string;
  time: string;
  onDay: (day: string) => void;
  onTime: (time: string) => void;
  className?: string;
}) {
  const { t } = useTranslation("desk");
  const times = !time || HALF_HOURS.includes(time) ? HALF_HOURS : [...HALF_HOURS, time].sort();
  return (
    <div className={cn("grid grid-cols-2 gap-2", className)}>
      <label className="font-semibold">
        {t("day")}
        <input
          type="date"
          value={day}
          min={dayKey(new Date())}
          onChange={(e) => onDay(e.target.value)}
          className="field mt-1 h-14"
        />
      </label>
      <label className="font-semibold">
        {t("time")}
        <select
          value={time}
          onChange={(e) => onTime(e.target.value)}
          className="field mt-1 h-14 text-lg"
        >
          <option value="" disabled />
          {times.map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
      </label>
    </div>
  );
}
