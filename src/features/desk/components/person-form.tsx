import { useRef, useState, type FormEvent } from "react";
import { Image, Loader, Trash } from "@/components/icons";
import { toast } from "sonner";

import {
  Choices,
  DeleteButton,
  LiveSwitch,
  OnOff,
  Problem,
  TextInput,
  useRoles,
} from "@/features/desk/components/form-parts";
import { FieldProblem } from "@/components/shared/field-label";
import { ImageDrop } from "@/components/shared/image-drop";
import { PhoneField } from "@/components/shared/phone-field";
import { ActionBar } from "@/components/ui/action-bar";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth/use-auth";
import { money } from "@/features/desk/queries/businesses";
import { useDeleteStaff, useSavePerson } from "@/features/desk/queries/staff";
import { useSetBookable, type StaffServiceAssignment } from "@/features/desk/queries/services";
import { saveProblem } from "@/features/desk/save-problem";
import { useAlive } from "@/hooks/use-alive";
import { useMissing } from "@/hooks/use-missing";
import { useUnsaved } from "@/hooks/use-unsaved";
import { useTranslation } from "@/lib/i18n/hooks";
import type { NamespaceKeyMap } from "@/lib/i18n/keys.gen";
import { guessCountryCode, isValidNational, splitE164, toE164 } from "@/lib/phone";
import { getCountryByCode, getDefaultCountry } from "@/lib/reference-data";
import { shrinkPhoto } from "@/lib/shrink-photo";
import { uploadAndSign } from "@/lib/storage";

type DeskKey = NamespaceKeyMap["desk"];

export type PersonDraft = {
  id: string;
  isNew: boolean;
  businessId: string;
  name: string;
  title: string;
  avatarUrl: string | null;
  isActive: boolean;
  /** Undefined while unknown: then it is left alone instead of being erased. */
  email?: string;
  phone?: string;
  hasLogin: boolean;
  bio: string;
  years: string;
  languages: string;
  certificates: string;
  portfolio: string[];
  social: Record<string, string>;
  assignments: StaffServiceAssignment[];
};

export const newPerson = (
  businessId: string,
  title: string,
  services: { id: string }[],
): PersonDraft => ({
  id: crypto.randomUUID(),
  isNew: true,
  businessId,
  name: "",
  title,
  avatarUrl: null,
  isActive: true,
  email: "",
  phone: "",
  hasLogin: false,
  bio: "",
  years: "",
  languages: "",
  certificates: "",
  portfolio: [],
  social: {},
  // Most people in a small salon do everything: untick instead of ticking.
  assignments: services.map((s) => ({
    serviceId: s.id,
    customPrice: null,
    customDuration: null,
  })),
});

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

const toList = (text: string) =>
  text
    .split(/[,،]/)
    .map((v) => v.trim())
    .filter(Boolean);

export function PersonForm({
  start,
  services,
  currency,
  onDone,
  onSendLogin,
  onResetPassword,
}: {
  start: PersonDraft;
  services: { id: string; name: string; price: number }[];
  currency: string;
  /** Called with the person's id once saved, or null when deleted. */
  onDone: (savedId: string | null, isNew: boolean) => void;
  /** Left out for someone new: there is no account to send anything to yet. */
  onSendLogin?: (staffId: string, email: string) => Promise<void>;
  onResetPassword?: (staffId: string) => Promise<void>;
}) {
  const { t } = useTranslation("desk");
  const { user } = useAuth();
  const roles = useRoles();
  const save = useSavePerson();
  const bookable = useSetBookable();
  const remove = useDeleteStaff();
  const morePhotos = useRef<HTMLInputElement>(null);
  const otherPhoto = useRef<HTMLInputElement>(null);
  const [replacing, setReplacing] = useState<string | null>(null);

  const [form, setForm] = useState(start);
  // What is saved: the switch below saves by itself.
  const [saved, setSaved] = useState(start);
  const [phone, setPhone] = useState(() =>
    start.phone ? splitE164(start.phone) : { countryCode: guessCountryCode(), national: "" },
  );
  const [phoneTouched, setPhoneTouched] = useState(false);
  const [photo, setPhoto] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState<DeskKey | null>(null);
  const isNew = start.isNew;
  const missing = useMissing<DeskKey>();
  const alive = useAlive();
  const page = useRef<HTMLFormElement>(null);
  const changed = Boolean(photo) || phoneTouched || JSON.stringify(form) !== JSON.stringify(saved);
  const leaveFreely = useUnsaved(changed, () => page.current?.requestSubmit());
  const set = (patch: Partial<PersonDraft>) => {
    setForm((f) => ({ ...f, ...patch }));
    Object.keys(patch).forEach(missing.clear);
  };

  const roleOptions =
    form.title && !roles.options.some((r) => r.value === start.title)
      ? [{ value: start.title, label: roles.label(start.title) }, ...roles.options]
      : roles.options;

  function toggleService(serviceId: string) {
    const on = form.assignments.some((a) => a.serviceId === serviceId);
    set({
      assignments: on
        ? form.assignments.filter((a) => a.serviceId !== serviceId)
        : [...form.assignments, { serviceId, customPrice: null, customDuration: null }],
    });
  }

  /** With `instead`, the new photo takes the place of that one. */
  async function addPhotos(files: FileList | null, instead?: string | null) {
    if (!files?.length || !user) return;
    setBusy(true);
    try {
      const urls: string[] = [];
      for (const file of Array.from(files).slice(0, instead ? 1 : 6)) {
        const small = await shrinkPhoto(file);
        if (small) urls.push(await uploadAndSign("business-media", user.id, small));
      }
      setForm((f) => ({
        ...f,
        portfolio: instead
          ? f.portfolio.map((url) => (url === instead ? (urls[0] ?? url) : url))
          : [...f.portfolio, ...urls],
      }));
    } catch {
      toast.error(t("photo_bad"));
    } finally {
      setBusy(false);
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    const dial = (getCountryByCode(phone.countryCode) ?? getDefaultCountry()).calling_code;
    setProblem(null);
    if (
      !missing.check([
        ["name", !form.name.trim() && "team_need_name"],
        ["title", !form.title && "team_need_role"],
        ["assignments", services.length > 0 && !form.assignments.length && "team_need_service"],
        [
          "phone",
          phoneTouched && phone.national && !isValidNational(dial, phone.national) && "need_phone",
        ],
        ["email", form.email?.trim() && !EMAIL.test(form.email.trim()) && "new_need_email"],
      ])
    )
      return;
    setBusy(true);
    try {
      const avatar =
        photo && user
          ? await uploadAndSign("business-media", user.id, photo).catch(() => {
              throw new Error("PHOTO");
            })
          : start.avatarUrl;
      await save.mutateAsync({
        businessId: start.businessId,
        id: start.id,
        person: {
          full_name: form.name.trim(),
          title: form.title,
          avatar_url: avatar,
          is_active: form.isActive,
          email: form.email === undefined ? undefined : form.email.trim() || null,
          phone: phoneTouched ? (phone.national ? toE164(dial, phone.national) : null) : undefined,
          bio: form.bio.trim() || null,
          experience_years: form.years ? Number(form.years) : null,
          languages: toList(form.languages),
          certificates: toList(form.certificates),
          portfolio: form.portfolio,
          social_links: Object.fromEntries(
            Object.entries(form.social).filter(([, value]) => value.trim()),
          ),
        },
        services: form.assignments,
      });
      toast.success(t("saved"));
      leaveFreely();
      if (alive.current) onDone(start.id, isNew);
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
      if (alive.current) onDone(null, false);
    } catch (err) {
      setProblem((err as { code?: string })?.code === "23503" ? "team_delete_blocked" : "error");
      setAsking(false);
    } finally {
      setBusy(false);
    }
  }

  async function send(action: () => Promise<void>) {
    setBusy(true);
    await action().finally(() => setBusy(false));
  }

  const email = form.email?.trim() ?? "";

  return (
    <form ref={page} noValidate onSubmit={submit} className="flex flex-1 flex-col gap-6">
      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-end gap-3">
        <ImageDrop
          label={t("svc_photo")}
          file={photo}
          onChange={(file) => {
            setPhoto(file);
            // Sent while the rest is being filled in, so saving does not wait for it.
            if (file && user) void uploadAndSign("business-media", user.id, file).catch(() => {});
          }}
          currentUrl={start.avatarUrl}
          shape="round"
          className="size-28"
        />
        <TextInput
          id="person-name"
          label={t("team_name")}
          field="name"
          required
          problem={missing.problem("name")}
          value={form.name}
          maxLength={120}
          onChange={(name) => set({ name })}
        />
      </div>
      <Choices
        legend={t("team_role")}
        field="title"
        required
        problem={missing.problem("title")}
        options={roleOptions}
        value={[form.title]}
        onToggle={(title) => set({ title })}
      />
      {services.length > 0 && (
        <Choices
          legend={t("team_does")}
          field="assignments"
          required
          problem={missing.problem("assignments")}
          options={services.map((s) => ({ value: s.id, label: s.name }))}
          value={form.assignments.map((a) => a.serviceId)}
          onToggle={toggleService}
        />
      )}
      <div data-field="phone" className="scroll-mt-24">
        <PhoneField
          id="person-phone"
          large
          value={phone}
          onChange={(next) => {
            setPhone(next);
            setPhoneTouched(true);
            missing.clear("phone");
          }}
          label={t("phone")}
          hint=""
        />
        <FieldProblem>{missing.problem("phone") && t("need_phone")}</FieldProblem>
      </div>
      <TextInput
        label={t("team_bio")}
        value={form.bio}
        multiline
        onChange={(bio) => set({ bio })}
      />
      <div>
        <p className="mb-2 text-lg font-semibold">{t("team_work")}</p>
        <div className="grid grid-cols-3 gap-2">
          {form.portfolio.map((url) => (
            <div key={url} className="relative aspect-square overflow-hidden rounded-2xl">
              <img src={url} alt="" className="size-full object-cover" />
              <button
                type="button"
                aria-label={t("remove")}
                onClick={() => set({ portfolio: form.portfolio.filter((p) => p !== url) })}
                className="press absolute end-1 top-1 grid size-11 place-items-center rounded-full bg-background text-destructive"
              >
                <Trash className="size-5" />
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setReplacing(url);
                  otherPhoto.current?.click();
                }}
                className="press absolute inset-x-1 bottom-1 min-h-11 rounded-xl bg-background px-1 text-sm font-semibold"
              >
                {t("photo_replace")}
              </button>
            </div>
          ))}
          <button
            type="button"
            aria-label={t("photo_add")}
            disabled={busy}
            onClick={() => morePhotos.current?.click()}
            className="press grid aspect-square place-items-center rounded-2xl bg-secondary"
          >
            {busy ? <Loader className="size-7 animate-spin" /> : <Image className="size-7" />}
          </button>
        </div>
        <input
          ref={otherPhoto}
          type="file"
          accept="image/*"
          aria-label={t("photo_change")}
          className="hidden"
          onChange={(e) => {
            void addPhotos(e.target.files, replacing);
            e.target.value = "";
          }}
        />
        <input
          ref={morePhotos}
          type="file"
          accept="image/*"
          multiple
          aria-label={t("team_work")}
          className="hidden"
          onChange={(e) => {
            void addPhotos(e.target.files);
          }}
        />
      </div>
      <div className="grid grid-cols-2 items-end gap-3">
        <TextInput
          label={t("team_years")}
          value={form.years}
          inputMode="numeric"
          onChange={(years) => set({ years })}
        />
        <TextInput
          label={t("team_languages")}
          value={form.languages}
          onChange={(languages) => set({ languages })}
        />
        {(["instagram", "tiktok", "website"] as const).map((key) => (
          <TextInput
            key={key}
            label={
              key === "website" ? t("team_website") : key === "tiktok" ? "TikTok" : "Instagram"
            }
            type="url"
            dir="ltr"
            value={form.social[key] ?? ""}
            onChange={(value) => set({ social: { ...form.social, [key]: value } })}
          />
        ))}
        <TextInput
          label={t("team_certificates")}
          value={form.certificates}
          onChange={(certificates) => set({ certificates })}
        />
      </div>
      {form.assignments.length > 0 && (
        <fieldset className="space-y-3">
          <legend className="mb-2 text-lg font-semibold">{t("team_own_price")}</legend>
          {form.assignments.map((a) => {
            const service = services.find((s) => s.id === a.serviceId);
            if (!service) return null;
            return (
              <label key={a.serviceId} className="flex items-center gap-3">
                <span className="min-w-0 flex-1 truncate">{service.name}</span>
                <input
                  inputMode="numeric"
                  placeholder={money(service.price, currency)}
                  value={a.customPrice ?? ""}
                  onChange={(e) => {
                    const digits = e.target.value.replace(/\D/g, "");
                    set({
                      assignments: form.assignments.map((x) =>
                        x === a ? { ...a, customPrice: digits ? Number(digits) : null } : x,
                      ),
                    });
                  }}
                  className="field h-13 w-36"
                />
              </label>
            );
          })}
        </fieldset>
      )}
      {form.email !== undefined && (
        <div className="space-y-2">
          <TextInput
            label={t("team_email")}
            field="email"
            problem={missing.problem("email")}
            type="email"
            dir="ltr"
            value={form.email}
            onChange={(value) => set({ email: value })}
          />
          {!isNew && email && onSendLogin && (
            <Button
              type="button"
              variant="outline"
              size="lg"
              className="w-full"
              disabled={busy}
              onClick={() => void send(() => onSendLogin(start.id, email))}
            >
              {t("team_send_login")}
            </Button>
          )}
          {!isNew && onResetPassword && start.hasLogin && start.email && (
            <Button
              type="button"
              variant="ghost"
              size="lg"
              className="w-full"
              disabled={busy}
              onClick={() => void send(() => onResetPassword(start.id))}
            >
              {t("team_reset")}
            </Button>
          )}
        </div>
      )}

      {isNew ? (
        <OnOff
          label={t("team_active")}
          on={form.isActive}
          onChange={(isActive) => set({ isActive })}
        />
      ) : (
        <LiveSwitch
          label={t("team_active")}
          on={form.isActive}
          ask={{ on: "ask_person_on", off: "ask_person_off" }}
          onChange={async (on) => {
            await bookable.mutateAsync({
              businessId: start.businessId,
              what: "staff",
              id: start.id,
              on,
            });
            setSaved((s) => ({ ...s, isActive: on }));
            set({ isActive: on });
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
