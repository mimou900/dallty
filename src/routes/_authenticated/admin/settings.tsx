import { useState, type FormEvent } from "react";
import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Bell,
  CalendarCheck,
  Check,
  ChevronRight,
  Clock,
  Image as ImageIcon,
  Link2,
  Loader2,
  MapPin,
  PauseCircle,
  ScrollText,
  Sofa,
  Store,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";

import {
  Choices,
  ListState,
  More,
  OnOff,
  Problem,
  SalonSelect,
  TextInput,
} from "@/components/admin/form-parts";
import { MapPinPicker } from "@/components/admin/map-pin-picker";
import { ImageDrop } from "@/components/dallty/image-drop";
import { PlacesAutocomplete } from "@/components/dallty/places-autocomplete";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { useHere } from "@/hooks/use-here";
import { invalidateCatalogue, useActiveBusiness } from "@/lib/admin";
import { citiesFor } from "@/lib/arab-cities";
import { businessTypeFor } from "@/lib/business-schema";
import {
  getBusinessSettings,
  saveBusinessSettings,
  type BusinessSettingsPatch,
} from "@/lib/business-settings.functions";
import { updateBusinessSlug } from "@/lib/business-slug.functions";
import { HALF_HOURS, useDeskDate } from "@/lib/desk-date";
import { useLocale } from "@/lib/i18n";
import { useTranslation } from "@/lib/i18n/hooks";
import type { NamespaceKeyMap } from "@/lib/i18n/keys.gen";
import { translate, useCategories } from "@/lib/reference-data";
import { validateSlugFormat } from "@/lib/slug-service";
import { uploadAndSign } from "@/lib/storage";

type DeskKey = NamespaceKeyMap["desk"];

const TABS = [
  { key: "salon", label: "set_salon", icon: Store },
  { key: "photos", label: "set_photos", icon: ImageIcon },
  { key: "place", label: "set_place", icon: MapPin },
  { key: "hours", label: "set_hours", icon: Clock },
  { key: "booking", label: "set_booking", icon: CalendarCheck },
  { key: "money", label: "set_money", icon: Wallet },
  { key: "comfort", label: "set_comfort", icon: Sofa },
  { key: "rules", label: "set_rules", icon: ScrollText },
  { key: "alerts", label: "set_alerts", icon: Bell },
  { key: "link", label: "set_link", icon: Link2 },
  { key: "pause", label: "set_pause", icon: PauseCircle },
] as const satisfies readonly { key: string; label: DeskKey; icon: LucideIcon }[];
type TabKey = (typeof TABS)[number]["key"];

export const Route = createFileRoute("/_authenticated/admin/settings")({
  validateSearch: (search: Record<string, unknown>): { tab?: TabKey } => {
    const tab = TABS.find((x) => x.key === search.tab);
    return tab ? { tab: tab.key } : {};
  },
  head: () => ({ meta: [{ title: "Dallty Business" }] }),
  component: SettingsPage,
});

type Hours = { weekday: number; is_closed: boolean; opens_at: string; closes_at: string };
type Saved = Awaited<ReturnType<typeof getBusinessSettings>>;

/** One subject at a time: a list of big rows, each opening one short form. */
function SettingsPage() {
  const { t } = useTranslation("desk");
  const { tab } = Route.useSearch();
  const { businessId: firstId, businesses, isLoading } = useActiveBusiness();
  const [chosen, setChosen] = useState<string | null>(null);
  const businessId = chosen ?? firstId;

  const settings = useQuery({
    queryKey: ["business-settings", businessId],
    enabled: Boolean(businessId),
    queryFn: () => getBusinessSettings({ data: { businessId: businessId! } }),
  });

  if (!tab)
    return (
      <div className="mx-auto max-w-2xl space-y-3">
        <SalonSelect salons={businesses} value={businessId} onChange={setChosen} />
        <ul className="space-y-2">
          {TABS.map(({ key, label, icon: Icon }) => (
            <li key={key}>
              <Link
                to="/admin/settings"
                search={{ tab: key }}
                className="press flex min-h-16 items-center gap-4 rounded-2xl border bg-card px-4 text-lg font-semibold"
              >
                <Icon aria-hidden className="size-6 shrink-0" />
                <span className="flex-1">{t(label)}</span>
                <ChevronRight aria-hidden className="size-5 shrink-0 rtl:rotate-180" />
              </Link>
            </li>
          ))}
        </ul>
      </div>
    );

  return (
    <div className="mx-auto max-w-2xl">
      <Link
        to="/admin/settings"
        search={{}}
        className="mb-4 inline-flex min-h-11 items-center gap-2 text-lg font-semibold"
      >
        <ArrowLeft className="size-5 rtl:rotate-180" /> {t("back")}
      </Link>
      <h2 className="mb-5 text-h2">{t(TABS.find((x) => x.key === tab)!.label)}</h2>
      {settings.data?.business && businessId ? (
        tab === "link" ? (
          <SalonLink businessId={businessId} slug={settings.data.business.slug ?? ""} />
        ) : (
          <SettingsForm
            key={`${tab}-${businessId}`}
            tab={tab}
            businessId={businessId}
            saved={settings.data}
          />
        )
      ) : (
        <ListState
          query={{
            isLoading: isLoading || settings.isLoading,
            isError: true,
            refetch: settings.refetch,
          }}
          empty=""
        />
      )}
    </div>
  );
}

/** A weekday with no saved hours is a closed day. */
function weekFrom(saved: Saved): Hours[] {
  const opens = (saved.business?.opens_at ?? "09:00").slice(0, 5);
  const closes = (saved.business?.closes_at ?? "19:00").slice(0, 5);
  return Array.from({ length: 7 }, (_, weekday) => {
    const day = saved.hours.find((h) => h.weekday === weekday);
    return {
      weekday,
      is_closed: saved.hours.length > 0 && !day,
      opens_at: day ? String(day.opens_at).slice(0, 5) : opens,
      closes_at: day ? String(day.closes_at).slice(0, 5) : closes,
    };
  });
}

const AMENITIES = [
  "wifi",
  "parking",
  "coffee",
  "wheelchair",
  "kids",
  "women_only",
  "men_only",
  "home_service",
  "hotel_service",
  "pet_friendly",
] as const;

function SettingsForm({
  tab,
  businessId,
  saved,
}: {
  tab: Exclude<TabKey, "link">;
  businessId: string;
  saved: Saved;
}) {
  const { t } = useTranslation("desk");
  const { t: tc } = useTranslation("client");
  const { lang } = useLocale();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const router = useRouter();
  const categories = useCategories();
  // Only what was changed is sent, so one form can never undo another.
  const [patch, setPatch] = useState<BusinessSettingsPatch>({});
  const [week, setWeek] = useState(() => weekFrom(saved));
  const [logo, setLogo] = useState<File | null>(null);
  const [cover, setCover] = useState<File | null>(null);
  const [problem, setProblem] = useState<DeskKey | null>(null);
  const set = (values: BusinessSettingsPatch) => setPatch((p) => ({ ...p, ...values }));
  const v = { ...saved.business, ...patch };
  const { locating, lost, locate } = useHere(set);

  const text = (
    key:
      | "name"
      | "name_ar"
      | "description"
      | "description_ar"
      | "phone"
      | "business_phone"
      | "business_email"
      | "website_url"
      | "instagram_url"
      | "facebook_url"
      | "tiktok_url"
      | "cancellation_policy"
      | "cancellation_policy_ar"
      | "house_rules"
      | "house_rules_ar"
      | "notify_email_address",
  ) => ({ value: v[key] ?? "", onChange: (value: string) => set({ [key]: value }) });
  const yesNo = (
    key:
      | "allow_waitlist"
      | "accept_cash"
      | "accept_card"
      | "require_deposit"
      | "notify_new_booking"
      | "notify_cancellation"
      | "notify_review"
      | "notify_daily_summary",
  ) => ({ on: Boolean(v[key]), onChange: (on: boolean) => set({ [key]: on }) });

  /** One tap on a usual value; a different saved value stays visible. */
  const pick = (
    legend: DeskKey,
    key:
      | "min_notice_hours"
      | "cancellation_hours"
      | "max_booking_days"
      | "buffer_minutes"
      | "slot_interval_minutes"
      | "deposit_percent",
    usual: number[],
    label: (n: number) => string,
  ) => {
    const now = Number(v[key] ?? usual[0]);
    const values = usual.includes(now) ? usual : [...usual, now].sort((a, b) => a - b);
    return (
      <Choices
        legend={t(legend)}
        options={values.map((n) => ({ value: String(n), label: label(n) }))}
        value={[String(now)]}
        onToggle={(n) => set({ [key]: Number(n) })}
      />
    );
  };
  const hours = (n: number) =>
    n === 0
      ? t("set_any_time")
      : n % 24 === 0
        ? t("set_days", { v1: n / 24 })
        : t("set_hours_n", { v1: n });

  const save = useMutation({
    mutationFn: async () => {
      const send = { ...patch };
      if (logo) send.logo_url = await uploadAndSign("business-media", user!.id, logo);
      if (cover)
        send.cover_url = send.image_url = await uploadAndSign("business-media", user!.id, cover);
      const open = week.find((d) => !d.is_closed);
      if (tab === "hours" && open) {
        send.opens_at = open.opens_at;
        send.closes_at = open.closes_at;
      }
      await saveBusinessSettings({
        data: { businessId, patch: send, hours: tab === "hours" ? week : undefined },
      });
    },
    onSuccess: async () => {
      toast.success(t("saved"));
      void queryClient.invalidateQueries({ queryKey: ["business-readiness"] });
      invalidateCatalogue(queryClient);
      await queryClient.invalidateQueries({ queryKey: ["business-settings", businessId] });
      // Back to the list, or to the page that asked for this.
      if (router.history.canGoBack()) router.history.back();
      else void router.navigate({ to: "/admin/settings", search: {} });
    },
    onError: () => toast.error(t("error")),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    const bad: DeskKey | null =
      tab === "salon" && (v.name ?? "").trim().length < 2
        ? "new_need_name"
        : tab === "salon" && !v.categories?.length
          ? "new_need_type"
          : tab === "salon" &&
              v.business_email &&
              !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.business_email.trim())
            ? "new_need_email"
            : tab === "place" && (v.city ?? "").trim().length < 2
              ? "new_need_city"
              : tab === "hours" && week.some((d) => !d.is_closed && d.opens_at >= d.closes_at)
                ? "order_error"
                : null;
    setProblem(bad);
    if (!bad) save.mutate();
  }

  return (
    <form noValidate onSubmit={submit} className="space-y-6">
      {tab === "salon" && (
        <>
          <TextInput label={t("svc_name")} maxLength={120} {...text("name")} />
          <Choices
            legend={t("new_type")}
            options={(categories.data ?? []).map((c) => ({
              value: c.default_name,
              label: translate(c, lang),
            }))}
            value={v.categories ?? []}
            onToggle={(name) => {
              const now = v.categories ?? [];
              const next = now.includes(name) ? now.filter((x) => x !== name) : [...now, name];
              set({ categories: next, business_type: businessTypeFor(next[0]) });
            }}
          />
          <TextInput label={t("phone")} type="tel" dir="ltr" maxLength={40} {...text("phone")} />
          <TextInput
            label={t("team_email")}
            type="email"
            dir="ltr"
            maxLength={160}
            {...text("business_email")}
          />
          <TextInput label={t("team_bio")} multiline {...text("description")} />
          <More>
            <TextInput label={t("set_name_ar")} maxLength={120} {...text("name_ar")} />
            <TextInput label={t("set_bio_ar")} multiline {...text("description_ar")} />
            <TextInput
              label="Instagram"
              type="url"
              dir="ltr"
              maxLength={300}
              {...text("instagram_url")}
            />
            <TextInput
              label="TikTok"
              type="url"
              dir="ltr"
              maxLength={300}
              {...text("tiktok_url")}
            />
            <TextInput
              label="Facebook"
              type="url"
              dir="ltr"
              maxLength={300}
              {...text("facebook_url")}
            />
            <TextInput
              label={t("team_website")}
              type="url"
              dir="ltr"
              maxLength={300}
              {...text("website_url")}
            />
            <TextInput
              label={t("set_private_phone")}
              type="tel"
              dir="ltr"
              maxLength={40}
              {...text("business_phone")}
            />
          </More>
        </>
      )}

      {tab === "photos" && (
        <>
          <ImageDrop label={t("new_logo")} file={logo} onChange={setLogo} currentUrl={v.logo_url} />
          <ImageDrop
            label={t("set_cover")}
            file={cover}
            onChange={setCover}
            currentUrl={v.cover_url}
            aspect="wide"
          />
        </>
      )}

      {tab === "place" && (
        <>
          <div>
            <Button
              type="button"
              variant="outline"
              size="lg"
              className="w-full"
              disabled={locating}
              onClick={locate}
            >
              {locating ? (
                <Loader2 className="animate-spin" />
              ) : patch.latitude ? (
                <Check />
              ) : (
                <MapPin />
              )}
              {t(patch.latitude ? "new_here_ok" : "new_here")}
            </Button>
            <Problem message={lost ? "new_here_error" : null} />
          </div>
          <label className="block">
            <span className="mb-2 block text-lg font-semibold">{t("new_city")}</span>
            <input
              list="salon-cities"
              value={v.city ?? ""}
              onChange={(e) => set({ city: e.target.value })}
              className="field h-14 text-lg"
            />
            <datalist id="salon-cities">
              {citiesFor(v.country_code ?? "DZ").map((c) => (
                <option key={c.en} value={c.en} />
              ))}
            </datalist>
          </label>
          <label className="block">
            <span className="mb-2 block text-lg font-semibold">{t("new_address")}</span>
            <PlacesAutocomplete
              className="field h-14 text-lg"
              placeholder=""
              value={v.address ?? ""}
              onChange={(address) => set({ address })}
              onSelect={(place) =>
                set({
                  address: place.address,
                  latitude: place.latitude,
                  longitude: place.longitude,
                  ...(place.city && { city: place.city }),
                  ...(place.district && { district: place.district, area: place.district }),
                  ...(place.postalCode && { postal_code: place.postalCode }),
                  ...(place.mapsUrl && { maps_url: place.mapsUrl }),
                  ...(place.country &&
                    place.countryCode && {
                      country: place.country,
                      country_code: place.countryCode.toUpperCase(),
                    }),
                })
              }
            />
          </label>
          <MapPinPicker
            value={
              v.latitude != null && v.longitude != null
                ? { lat: Number(v.latitude), lng: Number(v.longitude) }
                : null
            }
            onChange={(at) => set({ latitude: at.lat, longitude: at.lng })}
          />
        </>
      )}

      {tab === "hours" && <Week week={week} onChange={setWeek} />}

      {tab === "booking" && (
        <>
          <OnOff
            label={t("set_auto")}
            on={v.booking_confirmation === "automatic"}
            onChange={(on) =>
              set({ booking_confirmation: on ? "automatic" : "manual", instant_booking: on })
            }
          />
          {pick("set_notice", "min_notice_hours", [0, 1, 2, 24], hours)}
          {pick("set_cancel_until", "cancellation_hours", [0, 2, 24, 48], hours)}
          {pick("set_ahead", "max_booking_days", [7, 14, 30, 60, 90], (n) =>
            t("set_days", { v1: n }),
          )}
          <More>
            <OnOff label={t("set_waitlist")} {...yesNo("allow_waitlist")} />
            {pick("set_pause_between", "buffer_minutes", [0, 5, 10, 15], (n) =>
              t("minutes", { v1: n }),
            )}
            {pick("set_every", "slot_interval_minutes", [15, 30, 60], (n) =>
              t("minutes", { v1: n }),
            )}
          </More>
        </>
      )}

      {tab === "money" && (
        <>
          <div className="space-y-2">
            <OnOff label={t("set_cash")} {...yesNo("accept_cash")} />
            <OnOff label={t("set_card")} {...yesNo("accept_card")} />
            <OnOff
              label={t("set_deposit")}
              on={Boolean(v.require_deposit)}
              onChange={(on) =>
                set({
                  require_deposit: on,
                  ...(on && !v.deposit_percent && { deposit_percent: 20 }),
                })
              }
            />
          </div>
          {v.require_deposit && (
            <>
              {pick("set_deposit_how_much", "deposit_percent", [10, 20, 30, 50], (n) => `${n} %`)}
              <Choices
                legend={t("set_no_show")}
                options={[
                  { value: "no_charge", label: t("set_no_show_back") },
                  { value: "retain_deposit", label: t("set_no_show_keep") },
                  { value: "full_charge", label: t("set_no_show_full") },
                ]}
                value={[
                  (v.no_show_charge_policy ?? "no_charge") as
                    "no_charge" | "retain_deposit" | "full_charge",
                ]}
                onToggle={(value) => set({ no_show_charge_policy: value })}
              />
            </>
          )}
        </>
      )}

      {tab === "comfort" && (
        <Choices
          legend={t("set_comfort_q")}
          options={AMENITIES.map((a) => ({ value: a, label: tc(`amenity.${a}`) }))}
          value={(v.amenities ?? []) as (typeof AMENITIES)[number][]}
          onToggle={(a) => {
            const now = v.amenities ?? [];
            set({ amenities: now.includes(a) ? now.filter((x) => x !== a) : [...now, a] });
          }}
        />
      )}

      {tab === "rules" && (
        <>
          <TextInput label={t("set_rule_cancel")} multiline {...text("cancellation_policy")} />
          <TextInput label={t("set_rule_house")} multiline {...text("house_rules")} />
          <More>
            <TextInput
              label={t("set_rule_cancel_ar")}
              multiline
              {...text("cancellation_policy_ar")}
            />
            <TextInput label={t("set_rule_house_ar")} multiline {...text("house_rules_ar")} />
          </More>
        </>
      )}

      {tab === "alerts" && (
        <>
          <div className="space-y-2">
            <OnOff label={t("set_alert_new")} {...yesNo("notify_new_booking")} />
            <OnOff label={t("set_alert_cancel")} {...yesNo("notify_cancellation")} />
            <OnOff label={t("set_alert_review")} {...yesNo("notify_review")} />
            <OnOff label={t("set_alert_day")} {...yesNo("notify_daily_summary")} />
          </div>
          <TextInput
            label={t("set_alert_email")}
            type="email"
            dir="ltr"
            maxLength={160}
            {...text("notify_email_address")}
          />
        </>
      )}

      {tab === "pause" && (
        <>
          <OnOff
            label={t("set_open")}
            on={v.is_active !== false}
            onChange={(on) => set({ is_active: on })}
          />
          {v.is_active === false && <p className="text-lg">{t("set_open_off")}</p>}
        </>
      )}

      <Problem message={problem} />
      <Button type="submit" variant="lime" size="lg" className="w-full" disabled={save.isPending}>
        {save.isPending && <Loader2 className="animate-spin" />}
        {t("save")}
      </Button>
    </form>
  );
}

function Week({ week, onChange }: { week: Hours[]; onChange: (week: Hours[]) => void }) {
  const { t } = useTranslation("desk");
  const show = useDeskDate();
  const change = (weekday: number, values: Partial<Hours>) =>
    onChange(week.map((d) => (d.weekday === weekday ? { ...d, ...values } : d)));
  const first = week.find((d) => !d.is_closed);

  return (
    <div className="space-y-3">
      {week.map((d) => {
        const name = show.weekday(new Date(2026, 1, 1 + d.weekday));
        return (
          <div key={d.weekday} className="rounded-2xl border bg-card p-1.5">
            <button
              type="button"
              role="switch"
              aria-checked={!d.is_closed}
              onClick={() => change(d.weekday, { is_closed: !d.is_closed })}
              className="press flex min-h-13 w-full items-center justify-between rounded-xl px-3 text-lg font-semibold"
            >
              <span className="first-letter:uppercase">{name}</span>
              <span
                className={
                  d.is_closed
                    ? "rounded-full bg-secondary px-4 py-1.5"
                    : "rounded-full bg-primary px-4 py-1.5 text-primary-foreground"
                }
              >
                {t(d.is_closed ? "closed" : "open")}
              </span>
            </button>
            {!d.is_closed && (
              <div className="grid grid-cols-2 gap-2 p-1.5">
                {(["opens_at", "closes_at"] as const).map((key) => (
                  <select
                    key={key}
                    aria-label={`${name}, ${t(key === "opens_at" ? "from" : "to")}`}
                    value={d[key]}
                    onChange={(e) => change(d.weekday, { [key]: e.target.value })}
                    className="field h-14 text-lg"
                  >
                    {[...new Set([...HALF_HOURS, d[key]])].sort().map((h) => (
                      <option key={h}>{h}</option>
                    ))}
                  </select>
                ))}
              </div>
            )}
          </div>
        );
      })}
      {first && (
        <Button
          type="button"
          variant="outline"
          size="lg"
          className="w-full"
          onClick={() =>
            onChange(
              week.map((d) =>
                d.is_closed ? d : { ...d, opens_at: first.opens_at, closes_at: first.closes_at },
              ),
            )
          }
        >
          {t("same_hours")}
        </Button>
      )}
    </div>
  );
}

/** The salon's address on the internet. The old link keeps working. */
function SalonLink({ businessId, slug }: { businessId: string; slug: string }) {
  const { t } = useTranslation("desk");
  const queryClient = useQueryClient();
  const [value, setValue] = useState(slug);
  const [problem, setProblem] = useState<DeskKey | null>(null);
  const save = useMutation({
    mutationFn: () =>
      updateBusinessSlug({ data: { businessId, newSlug: value, redirectType: "owner_rename" } }),
    onSuccess: () => {
      toast.success(t("saved"));
      void queryClient.invalidateQueries({ queryKey: ["business-settings", businessId] });
      invalidateCatalogue(queryClient);
    },
    // Taken, or changed too often.
    onError: () => setProblem("set_link_refused"),
  });

  return (
    <form
      noValidate
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        const ok = validateSlugFormat(value).valid;
        setProblem(ok ? null : "set_link_bad");
        if (ok) save.mutate();
      }}
    >
      <p dir="ltr" className="break-all rounded-2xl bg-secondary p-4 text-lg">
        dallty.com/business/<strong>{value}</strong>
      </p>
      <TextInput
        label={t("set_link_name")}
        dir="ltr"
        maxLength={60}
        value={value}
        onChange={(next) => setValue(next.toLowerCase().replace(/\s+/g, "-"))}
      />
      <Problem message={problem} />
      <Button
        type="submit"
        variant="lime"
        size="lg"
        className="w-full"
        disabled={save.isPending || value === slug}
      >
        {save.isPending && <Loader2 className="animate-spin" />}
        {t("save")}
      </Button>
    </form>
  );
}
