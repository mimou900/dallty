import { Suspense, useRef, useState, type FormEvent } from "react";
import { lazyMap } from "@/lib/lazy-map";
import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bell,
  CalendarCheck,
  Check,
  Clock,
  Image as ImageIcon,
  Link as Link2,
  Loader,
  MapPin,
  Pause,
  Scroll,
  Armchair,
  Store,
  Wallet,
  type Icon,
} from "@/components/icons";
import { toast } from "sonner";
import {
  Choices,
  ListState,
  LiveSwitch,
  Problem,
  SalonSelect,
  TextInput,
} from "@/features/desk/components/form-parts";
import { FieldProblem } from "@/components/shared/field-label";
import { ImageDrop } from "@/components/shared/image-drop";
import { ROW, RowBody, RowGroup } from "@/components/shared/row-list";
import { ActionBar } from "@/components/ui/action-bar";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth/use-auth";
import { BackButton } from "@/components/shared/back-button";
import { saveProblem } from "@/features/desk/save-problem";
import { useAlive } from "@/hooks/use-alive";
import { useMissing } from "@/hooks/use-missing";
import { useUnsaved } from "@/hooks/use-unsaved";
import { useHere } from "@/hooks/use-here";
import { useActiveBusiness } from "@/features/desk/queries/businesses";
import { invalidateCatalogue } from "@/features/desk/queries/services";
import { PlaceFields } from "@/features/business/components/place-fields";
import { audienceOf, withAudience } from "@/features/business/audience";
import { businessTypeFor } from "@/features/business/business-schema";
import {
  getBusinessSettings,
  saveBusinessSettings,
  type BusinessSettingsPatch,
} from "@/features/business/api/business-settings.functions";
import { useLocale } from "@/lib/i18n";
import { useTranslation } from "@/lib/i18n/hooks";
import type { NamespaceKeyMap } from "@/lib/i18n/keys.gen";
import { categoryName, useCategories } from "@/lib/reference-data";
import { uploadAndSign } from "@/lib/storage";
import { type Hours, Week } from "@/features/desk/components/opening-hours-editor";
import { SalonLink } from "@/features/desk/components/salon-link";

export type DeskKey = NamespaceKeyMap["desk"];

const GROUPS = [
  {
    title: "set_group_page",
    tabs: [
      { key: "salon", label: "set_salon", about: "about_set_salon", icon: Store },
      { key: "photos", label: "set_photos", about: "about_set_photos", icon: ImageIcon },
      { key: "place", label: "set_place", about: "about_set_place", icon: MapPin },
      { key: "hours", label: "set_hours", about: "about_set_hours", icon: Clock },
      { key: "comfort", label: "set_comfort", about: "about_set_comfort", icon: Armchair },
      { key: "link", label: "set_link", about: "about_set_link", icon: Link2 },
    ],
  },
  {
    title: "set_group_booking",
    tabs: [
      { key: "booking", label: "set_booking", about: "about_set_booking", icon: CalendarCheck },
      { key: "money", label: "set_money", about: "about_set_money", icon: Wallet },
      { key: "rules", label: "set_rules", about: "about_set_rules", icon: Scroll },
      { key: "alerts", label: "set_alerts", about: "about_set_alerts", icon: Bell },
      { key: "pause", label: "set_pause", about: "about_set_pause", icon: Pause },
    ],
  },
] as const satisfies readonly {
  title: DeskKey;
  tabs: readonly { key: string; label: DeskKey; about: DeskKey; icon: Icon }[];
}[];
const TABS = GROUPS.flatMap((group) => [...group.tabs]);

type TabKey = (typeof TABS)[number]["key"];

const MapPinPicker = lazyMap(() => import("@/features/desk/components/map-pin-picker"));

export const Route = createFileRoute("/_authenticated/admin/settings")({
  validateSearch: (search: Record<string, unknown>): { tab?: TabKey } => {
    const tab = TABS.find((x) => x.key === search.tab);
    return tab ? { tab: tab.key } : {};
  },
  head: () => ({ meta: [{ title: "Dallty Business" }] }),
  component: SettingsPage,
});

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
      <div className="mx-auto max-w-2xl space-y-5">
        <SalonSelect salons={businesses} value={businessId} onChange={setChosen} />
        {GROUPS.map((group) => (
          <RowGroup key={group.title} title={t(group.title)}>
            {group.tabs.map(({ key, label, about, icon }) => (
              <li key={key}>
                <Link to="/admin/settings" search={{ tab: key }} className={ROW}>
                  <RowBody icon={icon} label={t(label)} about={t(about)} />
                </Link>
              </li>
            ))}
          </RowGroup>
        ))}
      </div>
    );

  return (
    <div className="mx-auto max-w-2xl">
      <BackButton to="/admin/settings" className="mb-4" />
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

/** These save by themselves, one tap at a time. The others have a Save button. */
const LIVE: readonly TabKey[] = ["booking", "money", "comfort", "pause"];

const AMENITIES = [
  "wifi",
  "parking",
  "coffee",
  "wheelchair",
  "kids",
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
  const { t: tm } = useTranslation("marketplace");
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
  const [weekChanged, setWeekChanged] = useState(false);
  const missing = useMissing<DeskKey>();
  const alive = useAlive();
  const page = useRef<HTMLFormElement>(null);
  const changed =
    !LIVE.includes(tab) &&
    (Object.keys(patch).length > 0 || weekChanged || Boolean(logo) || Boolean(cover));
  const leaveFreely = useUnsaved(changed, () => page.current?.requestSubmit());
  const set = (values: BusinessSettingsPatch) => {
    setPatch((p) => ({ ...p, ...values }));
    Object.keys(values).forEach(missing.clear);
  };

  /** Shows the new value everywhere at once, then lets the lists that use it catch up. */
  function keep(values: BusinessSettingsPatch) {
    queryClient.setQueryData<Saved>(
      ["business-settings", businessId],
      (old) => old && { ...old, business: { ...old.business, ...values } as Saved["business"] },
    );
    void queryClient.invalidateQueries({ queryKey: ["business-readiness"] });
    invalidateCatalogue(queryClient);
  }

  /** Saves one thing the moment it is tapped, and puts it back if that fails. */
  async function live(values: BusinessSettingsPatch) {
    setPatch(values);
    try {
      await saveBusinessSettings({ data: { businessId, patch: values } });
      keep(values);
    } finally {
      setPatch({});
    }
  }
  const tapped = (values: BusinessSettingsPatch) => {
    live(values).then(
      () => toast.success(t("saved"), { id: "saved" }),
      (err) => toast.error(t(saveProblem(err))),
    );
  };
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
  ) => ({ on: Boolean(v[key]), onChange: (on: boolean) => live({ [key]: on }) });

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
        onToggle={(n) => tapped({ [key]: Number(n) })}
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
      return send;
    },
    onSuccess: (sent) => {
      toast.success(t("saved"));
      keep(sent);
      void queryClient.invalidateQueries({ queryKey: ["business-settings", businessId] });
      leaveFreely();
      // They moved on while it was being saved: leave them where they are.
      if (!alive.current) return;
      // Back to the list, or to the page that asked for this.
      if (router.history.canGoBack()) router.history.back();
      else void router.navigate({ to: "/admin/settings", search: {} });
    },
    onError: (err) => {
      const why = saveProblem(err);
      setProblem(why);
      if (!alive.current) toast.error(t(why));
    },
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    setProblem(null);
    const email = (address: string | null | undefined) =>
      address?.trim() && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(address.trim()) && "new_need_email";
    const right =
      tab === "salon"
        ? missing.check([
            ["name", (v.name ?? "").trim().length < 2 && "new_need_name"],
            ["categories", !v.categories?.length && "new_need_type"],
            ["phone", !(v.phone ?? "").trim() && "need_phone"],
            ["business_email", email(v.business_email)],
          ])
        : tab === "place"
          ? missing.check([["city", (v.city ?? "").trim().length < 2 && "new_need_city"]])
          : tab === "alerts"
            ? missing.check([["notify_email_address", email(v.notify_email_address)]])
            : tab === "hours"
              ? missing.check([
                  [
                    "week",
                    week.some((d) => !d.is_closed && d.opens_at >= d.closes_at) && "order_error",
                  ],
                ])
              : true;
    if (right) save.mutate();
  }

  return (
    <form ref={page} noValidate onSubmit={submit} className="space-y-6">
      {tab === "salon" && (
        <>
          <TextInput
            label={t("svc_name")}
            maxLength={120}
            field="name"
            required
            problem={missing.problem("name")}
            {...text("name")}
          />
          <Choices
            legend={t("new_who")}
            options={(["women", "men", "both"] as const).map((side) => ({
              value: side,
              label: tm(`who_${side}`),
            }))}
            value={[audienceOf(v)].filter((side) => side !== null)}
            onToggle={(side) => set({ amenities: withAudience(v.amenities, side) })}
          />
          <Choices
            legend={t("new_type")}
            field="categories"
            required
            problem={missing.problem("categories")}
            options={(categories.data ?? []).map((c) => ({
              value: c.default_name,
              label: categoryName(c, lang),
            }))}
            value={v.categories ?? []}
            onToggle={(name) => {
              const now = v.categories ?? [];
              const next = now.includes(name) ? now.filter((x) => x !== name) : [...now, name];
              set({ categories: next, business_type: businessTypeFor(next[0]) });
            }}
          />
          <TextInput
            label={t("phone")}
            type="tel"
            dir="ltr"
            maxLength={40}
            field="phone"
            required
            problem={missing.problem("phone")}
            {...text("phone")}
          />
          <TextInput
            label={t("team_email")}
            type="email"
            dir="ltr"
            maxLength={160}
            field="business_email"
            problem={missing.problem("business_email")}
            {...text("business_email")}
          />
          <TextInput label={t("team_bio")} multiline {...text("description")} />
          <TextInput label={t("set_name_ar")} maxLength={120} {...text("name_ar")} />
          <TextInput label={t("set_bio_ar")} multiline {...text("description_ar")} />
          <TextInput
            label="Instagram"
            type="url"
            dir="ltr"
            maxLength={300}
            {...text("instagram_url")}
          />
          <TextInput label="TikTok" type="url" dir="ltr" maxLength={300} {...text("tiktok_url")} />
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
            shape="wide"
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
                <Loader className="animate-spin" />
              ) : patch.latitude ? (
                <Check />
              ) : (
                <MapPin />
              )}
              {t(patch.latitude ? "new_here_ok" : "new_here")}
            </Button>
            <Problem message={lost ? "new_here_error" : null} />
          </div>
          <div data-field="city" className="scroll-mt-24">
            <PlaceFields required countryCode={v.country_code ?? "DZ"} value={v} onChange={set} />
            <FieldProblem>{missing.problem("city") && t("new_need_city")}</FieldProblem>
          </div>
          <label className="block">
            <span className="mb-2 block text-lg font-semibold">{t("new_address")}</span>
            <input
              className="field h-14 text-lg"
              autoComplete="street-address"
              maxLength={200}
              value={v.address ?? ""}
              onChange={(e) => set({ address: e.target.value })}
            />
          </label>
          <Suspense fallback={<div className="h-80 rounded-3xl bg-secondary" />}>
            <MapPinPicker
              value={
                v.latitude != null && v.longitude != null
                  ? { lat: Number(v.latitude), lng: Number(v.longitude) }
                  : null
              }
              onChange={(at) => set({ latitude: at.lat, longitude: at.lng })}
              address={[v.address, v.area, v.city].filter(Boolean).join(", ")}
              countryCode={v.country_code ?? "DZ"}
            />
          </Suspense>
        </>
      )}

      {tab === "hours" && (
        <div data-field="week">
          <Week
            week={week}
            onChange={(next) => {
              setWeek(next);
              setWeekChanged(true);
              missing.clear("week");
            }}
          />
          <FieldProblem>{missing.problem("week") && t("order_error")}</FieldProblem>
        </div>
      )}

      {tab === "booking" && (
        <>
          <LiveSwitch
            label={t("set_auto")}
            ask={{ on: "ask_auto_on", off: "ask_auto_off" }}
            on={v.booking_confirmation === "automatic"}
            onChange={(on) =>
              live({ booking_confirmation: on ? "automatic" : "manual", instant_booking: on })
            }
          />
          {pick("set_notice", "min_notice_hours", [0, 1, 2, 24], hours)}
          {pick("set_cancel_until", "cancellation_hours", [0, 2, 24, 48], hours)}
          {pick("set_ahead", "max_booking_days", [7, 14, 30, 60, 90], (n) =>
            t("set_days", { v1: n }),
          )}
          <LiveSwitch
            label={t("set_waitlist")}
            ask={{ on: "ask_waitlist_on", off: "ask_waitlist_off" }}
            {...yesNo("allow_waitlist")}
          />
          {pick("set_pause_between", "buffer_minutes", [0, 5, 10, 15], (n) =>
            t("minutes", { v1: n }),
          )}
          {pick("set_every", "slot_interval_minutes", [15, 30, 60], (n) => t("minutes", { v1: n }))}
        </>
      )}

      {tab === "money" && (
        <>
          <div className="space-y-2">
            <LiveSwitch
              label={t("set_cash")}
              ask={{ on: "ask_cash_on", off: "ask_cash_off" }}
              {...yesNo("accept_cash")}
            />
            <LiveSwitch
              label={t("set_card")}
              ask={{ on: "ask_card_on", off: "ask_card_off" }}
              {...yesNo("accept_card")}
            />
            <LiveSwitch
              label={t("set_deposit")}
              ask={{ on: "ask_deposit_on", off: "ask_deposit_off" }}
              on={Boolean(v.require_deposit)}
              onChange={(on) =>
                live({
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
                onToggle={(value) => tapped({ no_show_charge_policy: value })}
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
            tapped({ amenities: now.includes(a) ? now.filter((x) => x !== a) : [...now, a] });
          }}
        />
      )}

      {tab === "rules" && (
        <>
          <TextInput label={t("set_rule_cancel")} multiline {...text("cancellation_policy")} />
          <TextInput label={t("set_rule_house")} multiline {...text("house_rules")} />
          <TextInput
            label={t("set_rule_cancel_ar")}
            multiline
            {...text("cancellation_policy_ar")}
          />
          <TextInput label={t("set_rule_house_ar")} multiline {...text("house_rules_ar")} />
        </>
      )}

      {tab === "alerts" && (
        <>
          <div className="space-y-2">
            <LiveSwitch label={t("set_alert_new")} {...yesNo("notify_new_booking")} />
            <LiveSwitch label={t("set_alert_cancel")} {...yesNo("notify_cancellation")} />
            <LiveSwitch label={t("set_alert_review")} {...yesNo("notify_review")} />
            <LiveSwitch label={t("set_alert_day")} {...yesNo("notify_daily_summary")} />
          </div>
          <TextInput
            label={t("set_alert_email")}
            type="email"
            dir="ltr"
            maxLength={160}
            field="notify_email_address"
            problem={missing.problem("notify_email_address")}
            {...text("notify_email_address")}
          />
        </>
      )}

      {tab === "pause" && (
        <>
          <LiveSwitch
            label={t("set_open")}
            ask={{ on: "ask_open_on", off: "ask_open_off" }}
            on={v.is_active !== false}
            onChange={(on) => live({ is_active: on })}
          />
          {v.is_active === false && <p className="text-lg">{t("set_open_off")}</p>}
        </>
      )}

      {changed && (
        <ActionBar aboveTabs>
          <Problem message={problem} />
          {missing.count > 0 && (
            <p className="font-semibold text-destructive">
              {t("missing_n", { v1: missing.count })}
            </p>
          )}
          <Button
            type="submit"
            variant="lime"
            size="lg"
            className="w-full"
            disabled={save.isPending}
          >
            {save.isPending && <Loader className="animate-spin" />}
            {t("save")}
          </Button>
        </ActionBar>
      )}
    </form>
  );
}
