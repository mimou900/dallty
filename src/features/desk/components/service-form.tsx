import { useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Loader } from "@/components/icons";

import {
  Choices,
  DeleteButton,
  LiveSwitch,
  OnOff,
  Problem,
  TextInput,
} from "@/features/desk/components/form-parts";
import { ImageDrop } from "@/components/shared/image-drop";
import { SelectField } from "@/components/shared/select-field";
import { ActionBar } from "@/components/ui/action-bar";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth/use-auth";
import {
  SERVICE_CATEGORIES,
  useDeleteService,
  useSaveService,
  useSetBookable,
} from "@/features/desk/queries/services";
import { serviceTypes, suggestServices } from "@/features/desk/service-names";
import { saveProblem } from "@/features/desk/save-problem";
import { useAlive } from "@/hooks/use-alive";
import { useMissing } from "@/hooks/use-missing";
import { useUnsaved } from "@/hooks/use-unsaved";
import { useCatalogLabels } from "@/features/business/catalog-labels";
import { useLocale } from "@/lib/i18n";
import { useTranslation } from "@/lib/i18n/hooks";
import type { NamespaceKeyMap } from "@/lib/i18n/keys.gen";
import { uploadAndSign } from "@/lib/storage";

type DeskKey = NamespaceKeyMap["desk"];

const MINUTES = ["15", "20", "30", "45", "60", "90", "120"];

export type ServiceDraft = {
  id: string;
  isNew: boolean;
  /** Kept as saved: these are not on the page. */
  image: string | null;
  processing: number;
  tag: string | null;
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

export const toText = (n: number | null | undefined) => (n ? String(n) : "");
const toNumber = (text: string) => (text ? Number(text) : null);

export const newService = (category: string, staffIds: string[]): ServiceDraft => ({
  id: crypto.randomUUID(),
  isNew: true,
  image: null,
  processing: 0,
  tag: "Standard",
  name: "",
  price: "",
  minutes: "",
  category,
  staffIds,
  promo: "",
  deposit: "",
  pause: "",
  description: "",
  visible: true,
});

/** Adds or changes a service. With `own`, a professional adds one that only they do. */
export function ServiceForm({
  start,
  salon,
  existing,
  people,
  currency,
  own = false,
  onDone,
}: {
  start: ServiceDraft;
  salon: { id: string; name: string; business_type: string | null; categories: string[] | null };
  existing: { id: string; name: string; category: string }[];
  people: { id: string; full_name: string }[];
  currency: string;
  own?: boolean;
  onDone: () => void;
}) {
  const { t } = useTranslation("desk");
  const labels = useCatalogLabels();
  const { user } = useAuth();
  const save = useSaveService(own);
  const bookable = useSetBookable();
  const remove = useDeleteService();
  const [form, setForm] = useState(start);
  // What is saved: the switch below saves by itself.
  const [saved, setSaved] = useState(start);
  const [photo, setPhoto] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState<DeskKey | null>(null);
  const missing = useMissing<DeskKey>();
  const alive = useAlive();
  const page = useRef<HTMLFormElement>(null);
  const isNew = start.isNew;
  const changed = Boolean(photo) || JSON.stringify(form) !== JSON.stringify(saved);
  const leaveFreely = useUnsaved(changed, () => page.current?.requestSubmit());
  const { lang } = useLocale();
  const suggestions = isNew
    ? suggestServices(form.name, serviceTypes(salon, existing), existing)
    : [];
  const set = (patch: Partial<ServiceDraft>) => {
    setForm((f) => ({ ...f, ...patch }));
    Object.keys(patch).forEach(missing.clear);
  };

  async function submit(e: FormEvent) {
    e.preventDefault();
    const minutes = Number(form.minutes);
    setProblem(null);
    if (
      !missing.check([
        ["name", !form.name.trim() && "svc_need_name"],
        ["price", !form.price && "svc_need_price"],
        ["promo", form.promo && Number(form.promo) >= Number(form.price) && "svc_bad_promo"],
        ["minutes", minutes < 5 && "svc_need_time"],
        [
          "staffIds",
          !own &&
            people.length > 1 &&
            !people.some((p) => form.staffIds.includes(p.id)) &&
            "svc_need_who",
        ],
      ])
    )
      return;
    setBusy(true);
    try {
      const image =
        photo && user
          ? await uploadAndSign("business-media", user.id, photo).catch(() => {
              throw new Error("PHOTO");
            })
          : start.image;
      await save.mutateAsync({
        businessId: salon.id,
        id: start.id,
        service: {
          name: form.name.trim(),
          price: Number(form.price),
          duration_minutes: minutes,
          category: form.category,
          discount_price: toNumber(form.promo),
          deposit: toNumber(form.deposit),
          cleanup_minutes: Number(form.pause),
          processing_minutes: start.processing,
          tag: start.tag,
          description: form.description.trim() || null,
          is_active: form.visible,
          image_url: image,
        },
        staffIds: form.staffIds,
      });
      toast.success(t("saved"));
      leaveFreely();
      if (alive.current) onDone();
    } catch (err) {
      const why = saveProblem(err);
      setProblem(why);
      if (!alive.current) toast.error(t(why));
    } finally {
      setBusy(false);
    }
  }

  async function erase() {
    setBusy(true);
    try {
      await remove.mutateAsync(start.id);
      leaveFreely();
      if (alive.current) onDone();
    } catch (err) {
      // 23503: appointments point to this service.
      setProblem((err as { code?: string })?.code === "23503" ? "delete_blocked" : "error");
      setAsking(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form ref={page} noValidate onSubmit={submit} className="flex flex-1 flex-col gap-6">
      <div>
        <TextInput
          id="svc-name"
          label={t("svc_name")}
          field="name"
          required
          problem={missing.problem("name")}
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
      <div className="grid grid-cols-2 items-start gap-3">
        <TextInput
          id="svc-price"
          label={t("svc_price")}
          field="price"
          required
          problem={missing.problem("price")}
          value={form.price}
          inputMode="numeric"
          suffix={currency}
          onChange={(price) => set({ price })}
        />
        <TextInput
          label={t("svc_promo")}
          field="promo"
          problem={missing.problem("promo")}
          value={form.promo}
          inputMode="numeric"
          suffix={currency}
          onChange={(promo) => set({ promo })}
        />
      </div>
      <div>
        <Choices
          legend={t("svc_time")}
          field="minutes"
          required
          problem={missing.problem("minutes")}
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
          onChange={(file) => {
            setPhoto(file);
            // Sent while the rest is being filled in, so saving does not wait for it.
            if (file && user) void uploadAndSign("business-media", user.id, file).catch(() => {});
          }}
          currentUrl={start.image}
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
          label: labels.serviceCategory(c),
        }))}
        className="h-14 text-lg"
      />
      {!own && people.length > 1 && (
        <Choices
          legend={t("svc_who")}
          field="staffIds"
          required
          problem={missing.problem("staffIds")}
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
      {isNew ? (
        <OnOff
          label={t("svc_visible")}
          on={form.visible}
          onChange={(visible) => set({ visible })}
        />
      ) : (
        <LiveSwitch
          label={t("svc_visible")}
          on={form.visible}
          ask={{ on: "ask_svc_show", off: "ask_svc_hide" }}
          onChange={async (on) => {
            await bookable.mutateAsync({
              businessId: salon.id,
              what: "services",
              id: start.id,
              on,
            });
            setSaved((s) => ({ ...s, visible: on }));
            set({ visible: on });
          }}
        />
      )}

      {!isNew && (
        <DeleteButton asking={asking} busy={busy} onAsk={setAsking} onDelete={() => void erase()} />
      )}
      <ActionBar>
        <Problem message={problem} />
        {missing.count > 0 && (
          <p className="font-semibold text-destructive">{t("missing_n", { v1: missing.count })}</p>
        )}
        <Button type="submit" variant="lime" size="lg" className="w-full" disabled={busy}>
          {busy && <Loader className="animate-spin" />}
          {t("save")}
        </Button>
      </ActionBar>
    </form>
  );
}
