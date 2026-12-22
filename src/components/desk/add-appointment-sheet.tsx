import { useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Check, X } from "lucide-react";
import { toast } from "sonner";

import { PhoneField, type PhoneFieldValue } from "@/components/dallty/phone-field";
import { Choices, Initials, ListLoading } from "@/components/desk/desk-ui";
import { SlotPicker, useStaffBranch } from "@/components/desk/slot-picker";
import { Button } from "@/components/ui/button";
import { ResponsiveSheet } from "@/components/ui/responsive-sheet";
import { useDateFormat } from "@/hooks/use-date-format";
import { useManagedServices, useManagedStaff, useStaffServices } from "@/lib/admin";
import { createWalkInBooking } from "@/lib/booking-engine.functions";
import { listBusinessCustomers } from "@/lib/business-crm.functions";
import { useDesk, useDeskError, useRefreshAppointments } from "@/lib/desk";
import { useTranslation } from "@/lib/i18n/hooks";
import { formatPhoneDisplay, isValidNational, splitE164, toE164 } from "@/lib/phone";
import { getCountryByCode, getDefaultCountry } from "@/lib/reference-data";
import { listMyAppointments } from "@/lib/staff-desk.functions";
import { cn } from "@/lib/utils";

type Client = { id: string | null; name: string; phone: string | null };
export type AddDefaults = {
  serviceIds?: string[];
  staffId?: string;
  startsAt?: Date;
  client?: Client;
};
type Step = "service" | "time" | "client";

/** What, when, who: the order people take a booking on the phone. */
export function AddAppointmentSheet({
  open,
  onOpenChange,
  defaults,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaults: AddDefaults;
}) {
  const { t } = useTranslation("desk");
  const fd = useDateFormat();
  const desk = useDesk();
  const explain = useDeskError();
  const refresh = useRefreshAppointments();
  const createBooking = useServerFn(createWalkInBooking);
  const ids = desk.business ? [desk.business.id] : [];
  const servicesQuery = useManagedServices(ids);
  const staffQuery = useManagedStaff(ids);
  const linksQuery = useStaffServices(ids);

  const [step, setStep] = useState<Step>(defaults.serviceIds?.length ? "time" : "service");
  const [serviceIds, setServiceIds] = useState<string[]>(defaults.serviceIds ?? []);
  const [chosenStaff, setChosenStaff] = useState<string | null>(defaults.staffId ?? null);
  const [startsAt, setStartsAt] = useState<Date | null>(defaults.startsAt ?? null);
  const [client, setClient] = useState<Client | null>(
    defaults.client?.id || defaults.client?.phone ? (defaults.client ?? null) : null,
  );
  const [name, setName] = useState(client ? "" : (defaults.client?.name ?? ""));
  const [phone, setPhone] = useState<PhoneFieldValue>({ countryCode: "DZ", national: "" });

  const links = useMemo(() => linksQuery.data ?? [], [linksQuery.data]);
  const services = (servicesQuery.data ?? []).filter(
    (s) =>
      s.is_active &&
      (!desk.isStaffOnly ||
        links.some((l) => l.staff_id === desk.staffId && l.service_id === s.id)),
  );
  const picked = services.filter((s) => serviceIds.includes(s.id));
  const total = picked.reduce((sum, s) => sum + Number(s.discount_price ?? s.price), 0);
  const minutes = picked.reduce((sum, s) => sum + s.duration_minutes, 0);
  // Free times are looked up for the longest service, the one hardest to fit.
  const longest = [...picked].sort((a, b) => b.duration_minutes - a.duration_minutes)[0];

  const able = (staffQuery.data ?? []).filter(
    (s) =>
      s.is_active &&
      serviceIds.every((id) => links.some((l) => l.staff_id === s.id && l.service_id === id)),
  );
  const staffId = able.find((s) => s.id === chosenStaff)?.id ?? able[0]?.id ?? null;
  const branch = useStaffBranch(staffId);

  const country = getCountryByCode(phone.countryCode) ?? getDefaultCountry();
  const phoneOk = isValidNational(country.calling_code, phone.national);
  const ready = Boolean(client?.id || (client?.phone && client.name) || (name.trim() && phoneOk));

  const create = useMutation({
    mutationFn: () => {
      const guest = client
        ? { name: client.name, phone: client.phone! }
        : { name: name.trim(), phone: toE164(country.calling_code, phone.national)! };
      return createBooking({
        data: {
          businessId: desk.business!.id,
          branchId: branch.data ?? undefined,
          serviceIds,
          staffId,
          startsAt: startsAt!.toISOString(),
          ...(client?.id
            ? { customerId: client.id }
            : { customerName: guest.name, customerPhone: guest.phone }),
        },
      });
    },
    onSuccess: () => {
      toast.success(t("appointment_added"));
      onOpenChange(false);
    },
    onError: (e) => {
      toast.error(explain(e));
      if (e instanceof Error && e.message.includes("SLOT_UNAVAILABLE")) {
        setStartsAt(null);
        setStep("time");
      }
    },
    onSettled: refresh,
  });

  const summary = [
    picked.map((s) => s.name).join(", "),
    startsAt && fd(startsAt, "EEE d MMM, HH:mm"),
    !desk.isStaffOnly && able.length > 1 && able.find((s) => s.id === staffId)?.full_name,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={onOpenChange}
      tall
      title={
        step === "service"
          ? t("which_service")
          : step === "time"
            ? t("which_time")
            : t("which_client")
      }
      description={step === "service" ? undefined : summary}
      onBack={
        step === "service" ? undefined : () => setStep(step === "client" ? "time" : "service")
      }
      footer={
        step === "service" ? (
          <Button
            variant="lime"
            size="lg"
            className="w-full"
            disabled={!picked.length}
            onClick={() => setStep(startsAt ? "client" : "time")}
          >
            {t("continue")}
            {picked.length > 0 && (
              <span className="font-normal">
                {desk.money(total)} · {t("minutes", { n: minutes })}
              </span>
            )}
          </Button>
        ) : step === "time" ? (
          <Button
            variant="lime"
            size="lg"
            className="w-full"
            disabled={!startsAt || !staffId}
            onClick={() => setStep("client")}
          >
            {startsAt
              ? t("continue_at", { when: fd(startsAt, "EEE d MMM, HH:mm") })
              : t("choose_time")}
          </Button>
        ) : (
          <Button
            variant="lime"
            size="lg"
            className="w-full"
            disabled={!ready || !startsAt || create.isPending}
            onClick={() => create.mutate()}
          >
            {create.isPending ? t("saving") : t("add_appointment")}
          </Button>
        )
      }
    >
      {step === "service" &&
        (servicesQuery.isLoading || linksQuery.isLoading ? (
          <ListLoading />
        ) : !services.length ? (
          <p className="rounded-2xl bg-secondary p-4">{t("no_services")}</p>
        ) : (
          <ul className="divide-y pb-4">
            {services.map((s) => {
              const on = serviceIds.includes(s.id);
              return (
                <li key={s.id}>
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={on}
                    onClick={() =>
                      setServiceIds((prev) =>
                        on ? prev.filter((x) => x !== s.id) : [...prev, s.id],
                      )
                    }
                    className="flex min-h-16 w-full items-center gap-3 py-2 text-start"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium">{s.name}</span>
                      <span className="text-muted-foreground">
                        {desk.money(Number(s.discount_price ?? s.price))} ·{" "}
                        {t("minutes", { n: s.duration_minutes })}
                      </span>
                    </span>
                    <span
                      aria-hidden
                      className={cn(
                        "grid size-7 shrink-0 place-items-center rounded-lg border-2",
                        on ? "border-primary bg-primary text-primary-foreground" : "border-input",
                      )}
                    >
                      {on && <Check className="size-4" strokeWidth={3} />}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        ))}

      {step === "time" && (
        <div className="space-y-5 pb-4">
          {!desk.isStaffOnly && able.length > 1 && (
            <Choices
              label={t("with")}
              value={staffId ?? ""}
              onChange={(id) => (setChosenStaff(id), setStartsAt(null))}
              options={able.map((s) => ({ value: s.id, label: s.full_name }))}
            />
          )}
          {!staffQuery.isLoading && !linksQuery.isLoading && !able.length ? (
            <p className="rounded-2xl bg-secondary p-4">{t("err_specialist")}</p>
          ) : staffId && branch.data && longest ? (
            <SlotPicker
              key={staffId}
              staffId={staffId}
              branchId={branch.data}
              serviceId={longest.id}
              value={startsAt}
              onChange={setStartsAt}
              allowNow
            />
          ) : (
            <ListLoading rows={3} />
          )}
        </div>
      )}

      {step === "client" &&
        (client ? (
          <div className="flex items-center gap-3 rounded-2xl border p-4">
            <Initials name={client.name} />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold">{client.name || t("client")}</span>
              {client.phone && (
                <bdi dir="ltr" className="text-muted-foreground">
                  {formatPhoneDisplay(client.phone)}
                </bdi>
              )}
            </span>
            <button
              type="button"
              aria-label={t("change_client")}
              onClick={() => {
                setName(client.name);
                if (client.phone) setPhone(splitE164(client.phone));
                setClient(null);
              }}
              className="grid size-11 shrink-0 place-items-center rounded-full hover:bg-secondary"
            >
              <X className="size-5" />
            </button>
          </div>
        ) : (
          <div className="space-y-4 pb-4">
            <div>
              <label htmlFor="desk-client-name" className="mb-1.5 block text-sm font-semibold">
                {t("client_name")}
              </label>
              <input
                id="desk-client-name"
                value={name}
                maxLength={120}
                autoComplete="off"
                onChange={(e) => setName(e.target.value)}
                className="field"
              />
              <KnownClients term={name} onPick={setClient} />
            </div>
            <PhoneField
              id="desk-client-phone"
              label={t("client_phone")}
              hint={t("client_phone_hint")}
              value={phone}
              onChange={setPhone}
            />
          </div>
        ))}
    </ResponsiveSheet>
  );
}

/** People already in the book whose name or number matches what is being typed. */
function KnownClients({ term, onPick }: { term: string; onPick: (client: Client) => void }) {
  const { t } = useTranslation("desk");
  const { business, isStaffOnly } = useDesk();
  const fetchAll = useServerFn(listBusinessCustomers);
  const fetchMine = useServerFn(listMyAppointments);
  const query = useQuery({
    queryKey: ["business-customers", business?.id, "names", isStaffOnly],
    enabled: Boolean(business),
    staleTime: 60_000,
    retry: false,
    queryFn: async (): Promise<Client[]> => {
      if (isStaffOnly) return (await fetchMine()).customers;
      const all = await fetchAll({ data: { businessId: business!.id } });
      return all.map((c) => ({ id: c.isGuest ? null : c.id, name: c.fullName, phone: c.phone }));
    },
  });
  const q = term.trim().toLowerCase();
  if (q.length < 2) return null;
  const digits = q.replace(/\D/g, "").replace(/^0/, "");
  const matches = (query.data ?? [])
    .filter(
      (c) => c.name.toLowerCase().includes(q) || (digits.length > 2 && c.phone?.includes(digits)),
    )
    .slice(0, 4);
  if (!matches.length) return null;
  return (
    <ul aria-label={t("known_clients")} className="mt-2 divide-y rounded-2xl border">
      {matches.map((c) => (
        <li key={c.id ?? c.phone}>
          <button
            type="button"
            onClick={() => onPick(c)}
            className="flex min-h-14 w-full items-center gap-3 px-3 text-start hover:bg-secondary"
          >
            <Initials name={c.name} className="size-9 text-sm" />
            <span className="min-w-0 flex-1 truncate font-medium">{c.name}</span>
            {c.phone && (
              <bdi dir="ltr" className="shrink-0 text-sm text-muted-foreground">
                {formatPhoneDisplay(c.phone)}
              </bdi>
            )}
          </button>
        </li>
      ))}
    </ul>
  );
}
