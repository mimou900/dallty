import {
  createContext,
  useContext,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader, X } from "@/components/icons";
import { toast } from "sonner";

import { FieldProblem, Star } from "@/components/shared/field-label";
import { useMissing } from "@/hooks/use-missing";
import { useAlive } from "@/hooks/use-alive";
import { useUnsaved } from "@/hooks/use-unsaved";
import { saveProblem } from "@/features/desk/save-problem";
import { Choice, SalonSelect } from "@/features/desk/components/form-parts";
import { PhoneField, type PhoneFieldValue } from "@/components/shared/phone-field";
import { ActionBar } from "@/components/ui/action-bar";
import { Button } from "@/components/ui/button";
import { FullPage } from "@/components/ui/full-page";
import {
  money,
  useActiveBusiness,
  useActiveCurrency,
  useManagedBranches,
} from "@/features/desk/queries/businesses";
import { useManagedStaff, useMyPlaces } from "@/features/desk/queries/staff";
import { useManagedServices, useStaffServices } from "@/features/desk/queries/services";
import { createWalkInBooking } from "@/features/booking/api/booking-engine.functions";
import { salonClientsQuery } from "@/features/desk/queries/clients";
import { dayKey, timeList, useDeskDate } from "@/features/desk/desk-date";
import { useTranslation } from "@/lib/i18n/hooks";
import type { NamespaceKeyMap } from "@/lib/i18n/keys.gen";
import { guessCountryCode, isValidNational, splitE164, toE164 } from "@/lib/phone";
import { getCountryByCode, getDefaultCountry } from "@/lib/reference-data";
import { listMyClients } from "@/features/desk/api/staff-desk.functions";
import { cn } from "@/lib/utils";
import { asOptions, SelectField } from "@/components/shared/select-field";

type DeskKey = NamespaceKeyMap["desk"];

/** What is already known when the form opens, e.g. the time tapped in the calendar. */
export type AddStart = {
  start?: Date;
  staffId?: string;
  businessId?: string;
  client?: { id: string | null; name: string; phone: string };
};

const AddBookingContext = createContext<(from?: AddStart) => void>(() => {});

/** Opens the one "add an appointment" form from anywhere on the salon side. */
export const useAddBooking = () => useContext(AddBookingContext);

export function AddBookingProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState<AddStart>({});
  const { t } = useTranslation("desk");
  return (
    <AddBookingContext.Provider
      value={(next = {}) => {
        setFrom(next);
        setOpen(true);
      }}
    >
      {children}
      <FullPage open={open} onOpenChange={setOpen} title={t("add")}>
        <AddBookingForm from={from} onDone={() => setOpen(false)} />
      </FullPage>
    </AddBookingContext.Provider>
  );
}

function AddBookingForm({ from, onDone }: { from: AddStart; onDone: () => void }) {
  const { t } = useTranslation("desk");
  const show = useDeskDate();
  const queryClient = useQueryClient();
  const currency = useActiveCurrency();
  const { businesses } = useActiveBusiness();
  const { isStaffOnly, places } = useMyPlaces();
  const [salon, setSalon] = useState<string | null>(from.businessId ?? null);
  const businessId = salon ?? businesses[0]?.id ?? null;
  const ids = useMemo(() => (businessId ? [businessId] : []), [businessId]);

  const services = useManagedServices(ids);
  const links = useStaffServices(ids);
  const team = (useManagedStaff(ids).data ?? []).filter((s) => s.is_active);
  const branches = useManagedBranches(ids).data ?? [];

  const [serviceIds, setServiceIds] = useState<string[]>([]);
  const [staffId, setStaffId] = useState<string | null>(from.staffId ?? null);
  const [branchId, setBranchId] = useState("");
  const [name, setName] = useState(from.client?.name ?? "");
  const [phone, setPhone] = useState<PhoneFieldValue>(() =>
    from.client?.phone
      ? splitE164(from.client.phone)
      : { countryCode: guessCountryCode(), national: "" },
  );
  const [customerId, setCustomerId] = useState<string | null>(from.client?.id ?? null);
  const [now, setNow] = useState(!from.start);
  const [day, setDay] = useState(() => dayKey(from.start ?? new Date()));
  const [time, setTime] = useState(() => (from.start ? show.time(from.start) : ""));
  const [problem, setProblem] = useState<DeskKey | null>(null);
  const missing = useMissing<DeskKey>();
  const alive = useAlive();
  const page = useRef<HTMLFormElement>(null);
  const leaveFreely = useUnsaved(serviceIds.length > 0 || Boolean(name.trim()), () =>
    page.current?.requestSubmit(),
  );

  // Someone who already came: tap the name instead of typing the number again.
  const salonClients = useQuery({
    ...salonClientsQuery(businessId),
    enabled: Boolean(businessId) && !isStaffOnly,
  });
  const myClients = useQuery({
    queryKey: ["add-booking-clients", businessId],
    enabled: Boolean(businessId) && isStaffOnly,
    staleTime: 60_000,
    queryFn: () => listMyClients({ data: { businessId: businessId! } }),
  });
  const known = isStaffOnly
    ? myClients.data
    : salonClients.data?.map((c) => ({
        id: c.id,
        name: c.fullName,
        isGuest: c.isGuest,
        phone: c.phone || null,
      }));
  const typed = name.trim().toLowerCase();
  const matches =
    typed.length >= 2 && !customerId
      ? (known ?? [])
          .filter((c) => c.name.toLowerCase() !== typed && c.name.toLowerCase().includes(typed))
          .slice(0, 4)
      : [];

  // Only what the chosen person can really do.
  const doer = isStaffOnly
    ? (places.find((p) => p.business_id === businessId)?.id ?? null)
    : (staffId ?? (team.length === 1 ? team[0].id : null));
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
      leaveFreely();
      if (alive.current) onDone();
    },
    onError: (err) =>
      setProblem(
        /UNAVAILABLE|NO_ELIGIBLE/.test(err instanceof Error ? err.message : "")
          ? "taken"
          : saveProblem(err),
      ),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    const dial = (getCountryByCode(phone.countryCode) ?? getDefaultCountry()).calling_code;
    setProblem(null);
    const ready = missing.check([
      ["service", !serviceIds.length && "need_service"],
      ["name", !name.trim() && "need_name"],
      ["phone", !customerId && !isValidNational(dial, phone.national) && "need_phone"],
      ["time", !now && !(day && time) && "need_time"],
    ]);
    if (ready) create.mutate();
  }

  /** At this person's own price, when they have one. */
  const priceOf = (s: (typeof offered)[number]) =>
    Number(
      (doer &&
        links.data?.find((l) => l.staff_id === doer && l.service_id === s.id)?.custom_price) ||
        (s.discount_price ?? s.price),
    );
  const loading = services.isLoading || links.isLoading;
  const picked = offered.filter((s) => serviceIds.includes(s.id));
  const total = picked.reduce((sum, s) => sum + priceOf(s), 0);

  return (
    <form ref={page} noValidate onSubmit={submit} className="flex flex-1 flex-col gap-7">
      <SalonSelect
        salons={businesses}
        value={businessId}
        onChange={(id) => {
          // Every salon has its own services, team and clients.
          setSalon(id);
          setServiceIds([]);
          setStaffId(null);
          setBranchId("");
          setCustomerId(null);
        }}
      />
      <div data-field="service" className="scroll-mt-24">
        <p className="mb-2 text-lg font-semibold">
          {t("which_service")}
          <Star />
        </p>
        {loading ? (
          <div className="h-14 animate-pulse rounded-2xl bg-muted" />
        ) : offered.length ? (
          <div className="space-y-2">
            {picked.map((s) => (
              <div
                key={s.id}
                className="flex min-h-14 items-center gap-3 rounded-2xl border border-primary bg-primary-surface ps-4 pe-1.5"
              >
                <span className="min-w-0 flex-1 font-semibold">{s.name}</span>
                <span className="shrink-0">{money(priceOf(s), currency)}</span>
                <button
                  type="button"
                  aria-label={`${t("remove")} · ${s.name}`}
                  onClick={() => setServiceIds(serviceIds.filter((id) => id !== s.id))}
                  className="press grid size-11 shrink-0 place-items-center rounded-full"
                >
                  <X className="size-5" />
                </button>
              </div>
            ))}
            {picked.length < offered.length && (
              <SelectField
                hideLabel
                search={offered.length > 6}
                label={t("which_service")}
                placeholder={t(picked.length ? "add_another_service" : "choose_service")}
                value=""
                onChange={(id) => {
                  setServiceIds([...serviceIds, id]);
                  missing.clear("service");
                }}
                options={offered
                  .filter((s) => !serviceIds.includes(s.id))
                  .map((s) => ({
                    value: s.id,
                    label: s.name,
                    hint: money(priceOf(s), currency),
                  }))}
                className="h-14 text-lg"
              />
            )}
          </div>
        ) : (
          <p>{t(isStaffOnly ? "no_services_pro" : "no_services")}</p>
        )}
        <FieldProblem>{missing.problem("service") && t("need_service")}</FieldProblem>
      </div>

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
        <div data-field="name" className="scroll-mt-24">
          <label htmlFor="add-name" className="mb-2 block text-lg font-semibold">
            {t("who")}
            <Star />
          </label>
          <input
            id="add-name"
            autoComplete="off"
            maxLength={120}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setCustomerId(null);
              missing.clear("name");
            }}
            aria-invalid={Boolean(missing.problem("name"))}
            className="field h-14 text-lg"
          />
          <FieldProblem>{missing.problem("name") && t("need_name")}</FieldProblem>
          {matches.length > 0 && (
            <div className="mt-2 grid gap-2">
              {matches.map((c) => (
                <Choice
                  key={c.id}
                  on={false}
                  onClick={() => {
                    setName(c.name);
                    // Someone the salon added by hand has no account, only a phone.
                    setCustomerId(c.isGuest ? null : c.id);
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
          <div data-field="phone" className="scroll-mt-24">
            <PhoneField
              id="add-phone"
              large
              value={phone}
              onChange={(next) => {
                setPhone(next);
                missing.clear("phone");
              }}
              label={t("phone")}
              required
              hint=""
            />
            <FieldProblem>{missing.problem("phone") && t("need_phone")}</FieldProblem>
          </div>
        )}
      </div>

      <fieldset data-field="time" className="scroll-mt-24">
        <legend className="mb-2 text-lg font-semibold">
          {t("when")}
          <Star />
        </legend>
        <div className="grid grid-cols-2 gap-2">
          <Choice on={now} onClick={() => setNow(true)} className="justify-center">
            {t("now")}
          </Choice>
          <Choice on={!now} onClick={() => setNow(false)} className="justify-center">
            {t("later")}
          </Choice>
        </div>
        {!now && <DayTime day={day} time={time} onDay={setDay} onTime={setTime} className="mt-3" />}
        <FieldProblem>{!now && missing.problem("time") && t("need_time")}</FieldProblem>
      </fieldset>

      <ActionBar>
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
          {create.isPending && <Loader className="animate-spin" />}
          {t("add_short")}
          {total > 0 && ` · ${money(total, currency)}`}
        </Button>
      </ActionBar>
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
  return (
    <div className={cn("grid grid-cols-2 gap-2", className)}>
      <label className="font-semibold">
        {t("day")}
        <input
          type="date"
          value={day}
          min={dayKey(new Date())}
          onChange={(e) => onDay(e.target.value)}
          className="field mt-1.5 h-14"
        />
      </label>
      <SelectField
        label={t("time")}
        value={time}
        onChange={onTime}
        placeholder="--:--"
        options={asOptions(timeList(time))}
        className="h-14 text-lg tabular-nums"
      />
    </div>
  );
}
