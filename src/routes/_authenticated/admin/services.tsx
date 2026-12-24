import { useMemo, useRef, useState, type FormEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";
import { ChevronRight, EyeOff, Loader, Plus } from "@/components/icons";

import {
  Choices,
  DeleteButton,
  OnOff,
  Problem,
  SalonSelect,
  TextInput,
} from "@/features/desk/components/form-parts";
import { ListingReadiness } from "@/features/desk/components/listing-readiness";
import { ImageDrop } from "@/components/shared/image-drop";
import { PropImage } from "@/components/shared/prop-image";
import { SelectField } from "@/components/shared/select-field";
import { ServiceTile } from "@/components/shared/tiles";
import { ListSkeleton } from "@/components/shared/skeletons";
import { ActionBar } from "@/components/ui/action-bar";
import { Button } from "@/components/ui/button";
import { FullPage } from "@/components/ui/full-page";
import { useAuth } from "@/features/auth/use-auth";
import { money, useActiveCurrency, useManagedBusinesses } from "@/features/desk/queries/businesses";
import { useCreateSalonCalendar, useManagedStaff } from "@/features/desk/queries/staff";
import {
  SERVICE_CATEGORIES,
  useDeleteService,
  useManagedServices,
  useSaveService,
  useStaffServices,
  useToggleStaffService,
  type ServiceInput,
} from "@/features/desk/queries/services";
import { serviceTypes, suggestServices } from "@/features/desk/service-names";
import { useCatalogLabels } from "@/features/business/catalog-labels";
import { useLocale } from "@/lib/i18n";
import { useTranslation } from "@/lib/i18n/hooks";
import type { NamespaceKeyMap } from "@/lib/i18n/keys.gen";
import { uploadAndSign } from "@/lib/storage";

export const Route = createFileRoute("/_authenticated/admin/services")({
  head: () => ({ meta: [{ title: "Services — Dallty Business" }] }),
  component: ServicesPage,
});

type DeskKey = NamespaceKeyMap["desk"];

const MINUTES = ["15", "20", "30", "45", "60", "90", "120"];

type Draft = {
  /** Fields as saved, so anything not shown here is kept as it is. */
  base: ServiceInput;
  name: string;
  price: string;
  minutes: string;
  category: string;
  staffIds: string[];
  promo: string;
  deposit: string;
  pause: string;
  description: string;
  visible: boolean;
};

const toText = (n: number | null | undefined) => (n ? String(n) : "");
const toNumber = (text: string) => (text ? Number(text) : null);

function ServicesPage() {
  const { t } = useTranslation("desk");
  const labels = useCatalogLabels();
  const currency = useActiveCurrency();
  const businessesQuery = useManagedBusinesses();
  const businesses = businessesQuery.data ?? [];
  const [chosen, setChosen] = useState<string | null>(null);
  const business = businesses.find((b) => b.id === chosen) ?? businesses[0] ?? null;
  const businessId = business?.id ?? null;
  const ids = useMemo(() => (businessId ? [businessId] : []), [businessId]);

  const services = useManagedServices(ids);
  const team = useManagedStaff(ids);
  const links = useStaffServices(ids);
  const [draft, setDraft] = useState<Draft | null>(null);

  const people = (team.data ?? []).filter((s) => s.is_active);
  const rows = services.data ?? [];
  const activeIds = new Set(rows.filter((s) => s.is_active).map((s) => s.id));
  const doersOf = (serviceId: string) =>
    (links.data ?? []).filter(
      (l) => l.service_id === serviceId && people.some((p) => p.id === l.staff_id),
    );

  const openNew = () =>
    setDraft({
      base: {
        business_id: businessId!,
        name: "",
        category: "",
        description: null,
        duration_minutes: 0,
        price: 0,
        discount_price: null,
        is_active: true,
        image_url: null,
        deposit: null,
        processing_minutes: 0,
        cleanup_minutes: 0,
        tag: "Standard",
      },
      name: "",
      price: "",
      minutes: "",
      category: serviceTypes(business!, rows)[0],
      staffIds: people.map((p) => p.id),
      promo: "",
      deposit: "",
      pause: "",
      description: "",
      visible: true,
    });

  const openEdit = (s: (typeof rows)[number]) =>
    setDraft({
      base: {
        id: s.id,
        business_id: s.business_id,
        name: s.name,
        category: s.category,
        description: s.description,
        duration_minutes: s.duration_minutes,
        price: Number(s.price),
        discount_price: s.discount_price === null ? null : Number(s.discount_price),
        is_active: s.is_active,
        image_url: s.image_url ?? null,
        deposit: s.deposit === null ? null : Number(s.deposit),
        processing_minutes: s.processing_minutes ?? 0,
        cleanup_minutes: s.cleanup_minutes ?? 0,
        tag: s.tag ?? "Standard",
      },
      name: s.name,
      price: String(Number(s.price)),
      minutes: String(s.duration_minutes),
      category: s.category,
      staffIds: (links.data ?? []).filter((l) => l.service_id === s.id).map((l) => l.staff_id),
      promo: toText(Number(s.discount_price)),
      deposit: toText(Number(s.deposit)),
      pause: toText(s.cleanup_minutes),
      description: s.description ?? "",
      visible: s.is_active,
    });

  if (businessesQuery.isLoading || services.isLoading || team.isLoading || links.isLoading)
    return <ListSkeleton />;
  if (services.isError || team.isError || links.isError)
    return <p className="py-8 text-center text-lg">{t("load_error")}</p>;
  if (!businessId) return null;

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <SalonSelect salons={businesses} value={businessId} onChange={setChosen} />

      {rows.length > 0 && (
        <ListingReadiness
          activeServices={activeIds.size}
          activeStaff={people.length}
          linkedPairs={
            (links.data ?? []).filter(
              (l) => activeIds.has(l.service_id) && people.some((p) => p.id === l.staff_id),
            ).length
          }
        />
      )}

      {rows.length === 0 ? (
        <div className="flex flex-col items-center py-6 text-center">
          <PropImage name="price-list" className="size-44" />
          <p className="mt-2 text-h3">{t("svc_empty")}</p>
        </div>
      ) : (
        <ul className="space-y-3">
          {rows.map((s) => (
            <li key={s.id}>
              <button
                type="button"
                onClick={() => openEdit(s)}
                className="press flex w-full items-center gap-3 rounded-3xl border bg-card p-3 text-start"
              >
                {s.image_url ? (
                  <img src={s.image_url} alt="" className="size-16 rounded-2xl object-cover" />
                ) : (
                  <ServiceTile category={s.category} className="size-16" />
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-lg font-semibold">{s.name}</span>
                  <span className="block text-muted-foreground">
                    {t("minutes", { v1: s.duration_minutes })} ·{" "}
                    {money(s.discount_price ?? s.price, currency)}
                  </span>
                  {!s.is_active ? (
                    <span className="flex items-center gap-1.5 font-semibold">
                      <EyeOff className="size-4" />
                      {t("svc_hidden")}
                    </span>
                  ) : (
                    people.length > 0 &&
                    doersOf(s.id).length === 0 && (
                      <span className="block font-semibold text-destructive">
                        {t("svc_nobody")}
                      </span>
                    )
                  )}
                </span>
                <ChevronRight className="size-5 shrink-0 rtl:rotate-180" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <ActionBar aboveTabs>
        <Button variant="lime" size="lg" className="w-full" onClick={openNew}>
          <Plus />
          {t("svc_add")}
        </Button>
      </ActionBar>

      <FullPage
        open={Boolean(draft)}
        onOpenChange={(open) => !open && setDraft(null)}
        title={t(draft?.base.id ? "svc_edit" : "svc_add")}
      >
        {draft && (
          <ServiceForm
            start={draft}
            salon={business}
            existing={rows}
            people={people}
            linked={(links.data ?? [])
              .filter((l) => l.service_id === draft.base.id)
              .map((l) => l.staff_id)}
            currency={currency}
            categoryLabel={labels.serviceCategory}
            onDone={() => setDraft(null)}
          />
        )}
      </FullPage>
    </div>
  );
}

function ServiceForm({
  start,
  salon,
  existing,
  people,
  linked,
  currency,
  categoryLabel,
  onDone,
}: {
  start: Draft;
  salon: { id: string; name: string; business_type: string | null; categories: string[] | null };
  existing: { id: string; name: string; category: string }[];
  people: { id: string; full_name: string }[];
  linked: string[];
  currency: string;
  categoryLabel: (category: string) => string;
  onDone: () => void;
}) {
  const { t } = useTranslation("desk");
  const { user } = useAuth();
  const save = useSaveService();
  const link = useToggleStaffService();
  const remove = useDeleteService();
  const [form, setForm] = useState(start);
  const [photo, setPhoto] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState<DeskKey | null>(null);
  const isNew = !start.base.id;
  const { lang } = useLocale();
  const suggestions = isNew
    ? suggestServices(form.name, serviceTypes(salon, existing), existing)
    : [];
  // If a later part fails, a second tap on Save changes this service instead of adding another.
  const savedId = useRef(start.base.id);
  const calendarId = useRef<string | null>(null);
  const createCalendar = useCreateSalonCalendar();
  const set = (patch: Partial<Draft>) => setForm((f) => ({ ...f, ...patch }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    const minutes = Number(form.minutes);
    const missing: DeskKey | null = !form.name.trim()
      ? "svc_need_name"
      : !form.price
        ? "svc_need_price"
        : minutes < 5
          ? "svc_need_time"
          : form.promo && Number(form.promo) >= Number(form.price)
            ? "svc_bad_promo"
            : null;
    setProblem(missing);
    if (missing) return;
    setBusy(true);
    try {
      const image =
        photo && user
          ? await uploadAndSign("business-media", user.id, photo)
          : start.base.image_url;
      const serviceId = await save.mutateAsync({
        ...start.base,
        id: savedId.current,
        name: form.name.trim(),
        price: Number(form.price),
        duration_minutes: minutes,
        category: form.category,
        discount_price: toNumber(form.promo),
        deposit: toNumber(form.deposit),
        cleanup_minutes: Number(form.pause),
        description: form.description.trim() || null,
        is_active: form.visible,
        image_url: image,
      });
      savedId.current = serviceId;
      if (!people.length) {
        const calendar = calendarId.current ?? (await createCalendar.mutateAsync(salon));
        calendarId.current = calendar;
        await link.mutateAsync({ staffId: calendar, serviceId, enabled: true });
      }
      for (const person of people) {
        const on = form.staffIds.includes(person.id);
        if (on !== linked.includes(person.id))
          await link.mutateAsync({ staffId: person.id, serviceId, enabled: on });
      }
      toast.success(t("saved"));
      onDone();
    } catch {
      setProblem("error");
    } finally {
      setBusy(false);
    }
  }

  async function erase() {
    setBusy(true);
    try {
      await remove.mutateAsync(start.base.id!);
      onDone();
    } catch (err) {
      // 23503: appointments point to this service.
      setProblem((err as { code?: string })?.code === "23503" ? "delete_blocked" : "error");
      setAsking(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form noValidate onSubmit={submit} className="flex flex-1 flex-col gap-6">
      <div>
        <TextInput
          id="svc-name"
          label={t("svc_name")}
          value={form.name}
          maxLength={120}
          onChange={(name) => set({ name })}
        />
        {suggestions.length > 0 && (
          <div
            role="group"
            aria-label={t("svc_ideas")}
            className="scrollbar-hide -mx-4 mt-1 flex gap-1.5 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0"
          >
            {suggestions.map((s) => (
              <button
                key={s.en + s.category}
                type="button"
                onClick={() =>
                  set({ name: s[lang], category: s.category, minutes: String(s.minutes) })
                }
                className="press flex min-h-11 shrink-0 items-center"
              >
                <span className="rounded-full bg-secondary px-3 py-1 text-sm font-medium">
                  {s[lang]}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="grid grid-cols-2 items-end gap-3">
        <TextInput
          id="svc-price"
          label={t("svc_price")}
          value={form.price}
          inputMode="numeric"
          suffix={currency}
          onChange={(price) => set({ price })}
        />
        <TextInput
          label={t("svc_promo")}
          value={form.promo}
          inputMode="numeric"
          suffix={currency}
          onChange={(promo) => set({ promo })}
        />
      </div>
      <div>
        <Choices
          legend={t("svc_time")}
          options={MINUTES.map((m) => ({ value: m, label: t("minutes", { v1: m }) }))}
          value={[form.minutes]}
          onToggle={(minutes) => set({ minutes })}
        />
        <label className="mt-3 flex items-center gap-3">
          <span>{t("svc_other_time")}</span>
          <input
            inputMode="numeric"
            autoComplete="off"
            maxLength={3}
            value={form.minutes}
            onChange={(e) => set({ minutes: e.target.value.replace(/\D/g, "") })}
            className="field w-24"
          />
        </label>
      </div>
      <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-3">
        <ImageDrop
          label={t("svc_photo")}
          file={photo}
          onChange={setPhoto}
          currentUrl={start.base.image_url}
          className="size-30"
        />
        <TextInput
          label={t("svc_text")}
          value={form.description}
          multiline
          className="h-30 resize-none"
          onChange={(description) => set({ description })}
        />
      </div>
      <SelectField
        label={t("svc_type")}
        value={form.category}
        onChange={(category) => set({ category })}
        options={[...new Set([...SERVICE_CATEGORIES, form.category])].map((c) => ({
          value: c,
          label: categoryLabel(c),
        }))}
        className="h-14 text-lg"
      />
      {people.length > 1 && (
        <Choices
          legend={t("svc_who")}
          options={people.map((p) => ({ value: p.id, label: p.full_name }))}
          value={form.staffIds}
          onToggle={(id) =>
            set({
              staffIds: form.staffIds.includes(id)
                ? form.staffIds.filter((x) => x !== id)
                : [...form.staffIds, id],
            })
          }
        />
      )}
      <div className="grid grid-cols-2 items-end gap-3">
        <TextInput
          label={t("svc_deposit")}
          value={form.deposit}
          inputMode="numeric"
          suffix={currency}
          onChange={(deposit) => set({ deposit })}
        />
        <TextInput
          label={t("svc_pause")}
          value={form.pause}
          inputMode="numeric"
          suffix={t("minutes", { v1: "" }).trim()}
          onChange={(pause) => set({ pause })}
        />
      </div>
      <OnOff label={t("svc_visible")} on={form.visible} onChange={(visible) => set({ visible })} />

      {!isNew && (
        <DeleteButton asking={asking} busy={busy} onAsk={setAsking} onDelete={() => void erase()} />
      )}
      <ActionBar>
        <Problem message={problem} />
        <Button type="submit" variant="lime" size="lg" className="w-full" disabled={busy}>
          {busy && <Loader className="animate-spin" />}
          {t("save")}
        </Button>
      </ActionBar>
    </form>
  );
}
