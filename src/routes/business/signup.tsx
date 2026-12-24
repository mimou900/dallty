import { Suspense, useEffect, useState, type FormEvent } from "react";
import { lazyMap } from "@/lib/lazy-map";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import type { User } from "@supabase/supabase-js";
import { ArrowLeft, Check, Loader, Man, MapPin, Woman } from "@/components/icons";
import { useQuery } from "@tanstack/react-query";

import { Problem, TextInput } from "@/features/desk/components/form-parts";
import { AccountGate, type AccountProfile } from "@/features/auth/components/account-gate";
import { ImageDrop } from "@/components/shared/image-drop";
import { PhoneField } from "@/components/shared/phone-field";
import { PropImage, propForCategory } from "@/components/shared/prop-image";
import { SimplePage } from "@/components/shared/simple-page";
import { ActionBar } from "@/components/ui/action-bar";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth/use-auth";
import { useHere } from "@/hooks/use-here";
import { supabase } from "@/integrations/supabase/client";
import { citiesFor } from "@/features/search/arab-cities";
import { registerBusiness } from "@/features/business/api/business.functions";
import { categorySuits, type Audience } from "@/features/business/audience";
import { businessDetailsSchema, businessTypeFor } from "@/features/business/business-schema";
import { timeList } from "@/features/desk/desk-date";
import { useLocale } from "@/lib/i18n";
import { useTranslation } from "@/lib/i18n/hooks";
import type { NamespaceKeyMap } from "@/lib/i18n/keys.gen";
import { isValidNational, splitE164, toE164 } from "@/lib/phone";
import {
  getCountryByCode,
  categoryName,
  getDefaultCountry,
  useCategories,
} from "@/lib/reference-data";
import { uploadAndSign } from "@/lib/storage";
import { cn } from "@/lib/utils";
import { asOptions, SelectField } from "@/components/shared/select-field";

const MapPinPicker = lazyMap(() => import("@/features/desk/components/map-pin-picker"));

export const Route = createFileRoute("/business/signup")({
  /** The question on screen, so the phone's Back button goes to the one before. */
  validateSearch: (s: Record<string, unknown>): { step?: number } => ({
    step: Number.isInteger(s.step) && Number(s.step) > 1 ? Number(s.step) : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Open your salon on Dallty" },
      { name: "description", content: "Your salon, your services and your bookings on Dallty." },
      { property: "og:title", content: "Open your salon on Dallty" },
      {
        property: "og:description",
        content: "Your salon, your services and your bookings on Dallty.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: NewSalonPage,
});

type DeskKey = NamespaceKeyMap["desk"];

function NewSalonPage() {
  const { t } = useTranslation("desk");
  const { hasRole, loading, rolesLoading } = useAuth();
  const navigate = useNavigate();
  const isPlatformAdmin = hasRole("super_admin") || hasRole("admin");

  // Platform admins manage salons, they never own one.
  useEffect(() => {
    if (!loading && !rolesLoading && isPlatformAdmin)
      void navigate({ to: "/admin/platform/overview", replace: true });
  }, [isPlatformAdmin, loading, rolesLoading, navigate]);

  return (
    <SimplePage prop="shop" business>
      <AccountGate title={t("new_phone")} next="/business/signup">
        {(user, profile) => <NewSalon user={user} profile={profile} />}
      </AccountGate>
    </SimplePage>
  );
}

const STEPS = ["name", "who", "type", "where", "photo", "hours"] as const;

const DRAFT_KEY = "dallty-new-salon";

type Draft = {
  name: string;
  who: Audience | null;
  types: string[];
  place: {
    countryCode: string;
    city: string;
    district: string;
    address: string;
    postalCode: string;
    mapsUrl: string;
    latitude: number | null;
    longitude: number | null;
  };
  phone: { countryCode: string; national: string };
  email: string;
  opensAt: string;
  closesAt: string;
};

/** What was already written: taking a photo or changing language can reload the page. */
function readDraft(userId: string): Partial<Draft> {
  try {
    const saved = JSON.parse(sessionStorage.getItem(DRAFT_KEY) ?? "null");
    return saved?.userId === userId ? saved.draft : {};
  } catch {
    return {};
  }
}

function NewSalon({ user, profile }: { user: User; profile: AccountProfile }) {
  const { t } = useTranslation("desk");
  const { t: tm } = useTranslation("marketplace");
  const { lang } = useLocale();
  const navigate = useNavigate();
  const categories = useCategories();
  const asked = (Route.useSearch().step ?? 1) - 1;
  const [saved] = useState(() => readDraft(user.id));
  const [problem, setProblem] = useState<DeskKey | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  const [name, setName] = useState(saved.name ?? "");
  const [who, setWho] = useState<Audience | null>(saved.who ?? null);
  const [types, setTypes] = useState<string[]>(saved.types ?? []);
  const [place, setPlace] = useState<Draft["place"]>({
    countryCode: getDefaultCountry().iso_code,
    city: "",
    district: "",
    address: "",
    postalCode: "",
    mapsUrl: "",
    latitude: null,
    longitude: null,
    ...saved.place,
  });
  const [phone, setPhone] = useState(() => saved.phone ?? splitE164(profile.phone));
  const [email, setEmail] = useState(saved.email ?? user.email ?? "");
  const [logo, setLogo] = useState<File | null>(null);
  const [cover, setCover] = useState<File | null>(null);
  const [opensAt, setOpensAt] = useState(saved.opensAt ?? "09:00");
  const [closesAt, setClosesAt] = useState(saved.closesAt ?? "19:00");
  const [terms, setTerms] = useState(false);

  // An owner who already has a salon belongs on its Today screen.
  const owned = useQuery({
    queryKey: ["owns-salon", user.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("businesses")
        .select("id")
        .eq("owner_id", user.id)
        .limit(1);
      if (error) throw error;
      return data.length > 0;
    },
    staleTime: Infinity,
  });
  useEffect(() => {
    if (owned.data && !done) void navigate({ to: "/admin", replace: true });
  }, [owned.data, done, navigate]);

  const dial = (getCountryByCode(phone.countryCode) ?? getDefaultCountry()).calling_code;

  function missingIn(index: number): DeskKey | null {
    switch (STEPS[index]) {
      case "name":
        return name.trim().length < 2 ? "new_need_name" : null;
      case "who":
        return who ? null : "new_need_who";
      case "type":
        return types.length ? null : "new_need_type";
      case "where":
        if (place.city.trim().length < 2) return "new_need_city";
        if (place.address.trim().length < 4) return "new_need_address";
        if (!isValidNational(dial, phone.national)) return "need_phone";
        return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim()) ? null : "new_need_email";
      case "photo":
        return logo ? null : "new_need_photo";
      default:
        if (opensAt >= closesAt) return "order_error";
        return terms ? null : "new_need_terms";
    }
  }

  // Never past a question that still needs an answer, whatever the address says.
  const blocked = STEPS.findIndex((_, index) => index < asked && missingIn(index));
  const step = Math.min(blocked < 0 ? asked : blocked, STEPS.length - 1);

  useEffect(() => {
    if (done) return;
    const draft: Draft = { name, who, types, place, phone, email, opensAt, closesAt };
    try {
      sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ userId: user.id, draft }));
    } catch {
      // Private browsing without storage: the form works, it is only not remembered.
    }
  }, [done, user.id, name, who, types, place, phone, email, opensAt, closesAt]);

  useEffect(() => setProblem(null), [step]);

  /** Barbers usually do this from the shop: the phone knows the exact place. */
  const { locating, lost, locate } = useHere((at) => setPlace((p) => ({ ...p, ...at })));

  async function submit(e: FormEvent) {
    e.preventDefault();
    const missing = missingIn(step);
    setProblem(missing);
    if (missing) return;
    if (step < STEPS.length - 1) {
      void navigate({ to: "/business/signup", search: { step: step + 2 } });
      return;
    }

    setBusy(true);
    try {
      const logoUrl = await uploadAndSign("business-media", user.id, logo!);
      const coverUrl = cover ? await uploadAndSign("business-media", user.id, cover) : "";
      const country = getCountryByCode(place.countryCode) ?? getDefaultCountry();
      await registerBusiness({
        data: {
          userId: user.id,
          business: businessDetailsSchema.parse({
            ...place,
            name,
            businessType: businessTypeFor(types[0]),
            categories: types,
            audience: who ?? undefined,
            businessEmail: email,
            businessPhone: toE164(dial, phone.national),
            country: country.default_name,
            opensAt,
            closesAt,
            logoUrl,
            coverUrl,
          }),
        },
      });
      sessionStorage.removeItem(DRAFT_KEY);
      setDone(true);
    } catch (err) {
      if (/already has a business/i.test(err instanceof Error ? err.message : "")) {
        window.location.assign("/admin");
        return;
      }
      setProblem("error");
    } finally {
      setBusy(false);
    }
  }

  if (done)
    return (
      <div className="flex flex-col items-center text-center">
        <PropImage name="opening" className="size-52" />
        <h1 className="mt-4 text-balance text-h1">{t("new_done")}</h1>
        <p className="mt-2 text-lg">{t("new_done_sub")}</p>
        <Button variant="lime" size="lg" className="mt-6 w-full" asChild>
          {/* A full load, so the new owner access is known. */}
          <a href="/admin/services">{t("setup_services")}</a>
        </Button>
      </div>
    );
  if (owned.isLoading || owned.data)
    return <div className="h-72 animate-pulse rounded-3xl bg-muted" />;

  const current = STEPS[step];
  const title = (
    {
      name: "new_name",
      who: "new_who",
      type: "new_type",
      where: "new_where",
      photo: "new_photo",
      hours: "new_hours",
    } as const
  )[current];

  return (
    <form noValidate onSubmit={submit} className="flex flex-1 flex-col gap-6 lg:flex-none">
      <div>
        <div className="flex min-h-11 items-center gap-3">
          {step > 0 && (
            <button
              type="button"
              aria-label={t("back")}
              disabled={busy}
              onClick={() =>
                void navigate({
                  to: "/business/signup",
                  search: { step: step > 1 ? step : undefined },
                  replace: true,
                })
              }
              className="press -ms-2 grid size-11 place-items-center rounded-full"
            >
              <ArrowLeft className="size-6 rtl:rotate-180" />
            </button>
          )}
          <span className="flex flex-1 gap-1.5" aria-hidden>
            {STEPS.map((s, i) => (
              <span
                key={s}
                className={cn("h-2 flex-1 rounded-full", i <= step ? "bg-primary" : "bg-secondary")}
              />
            ))}
          </span>
          <span className="text-muted-foreground">
            {t("new_step", { v1: step + 1, v2: STEPS.length })}
          </span>
        </div>
        <h1 className="mt-5 text-balance text-h1">{t(title)}</h1>
        {current === "type" && <p className="mt-1 text-lg">{t("new_type_help")}</p>}
      </div>

      {current === "name" && (
        <input
          autoFocus
          aria-label={t(title)}
          autoComplete="organization"
          maxLength={120}
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="field h-16 text-xl"
        />
      )}

      {current === "who" && (
        <div className="grid gap-3">
          {(["women", "men", "both"] as const).map((side) => (
            <button
              key={side}
              type="button"
              aria-pressed={who === side}
              onClick={() => {
                setWho(side);
                setTypes(types.filter((type) => categorySuits(type, side)));
              }}
              className={cn(
                "press flex min-h-18 items-center gap-3 rounded-3xl border-2 px-5 text-start text-lg font-semibold",
                who === side ? "border-primary bg-primary-surface" : "bg-card",
              )}
            >
              <span className="flex w-14 justify-center" aria-hidden>
                {side !== "men" && <Woman className="size-8" />}
                {side !== "women" && <Man className="size-8" />}
              </span>
              <span className="flex-1">{tm(`who_${side}`)}</span>
              {who === side && (
                <span className="grid size-8 place-items-center rounded-full bg-primary text-primary-foreground">
                  <Check className="size-5" weight="bold" />
                </span>
              )}
            </button>
          ))}
        </div>
      )}

      {current === "type" && (
        <div className="grid grid-cols-2 gap-3">
          {(categories.data ?? [])
            .filter((c) => categorySuits(c.default_name, who ?? "both"))
            .map((c) => {
              const on = types.includes(c.default_name);
              return (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() =>
                    setTypes(
                      on ? types.filter((x) => x !== c.default_name) : [...types, c.default_name],
                    )
                  }
                  className={cn(
                    "press relative flex flex-col items-center gap-1 rounded-3xl border-2 p-3 text-center font-semibold",
                    on ? "border-primary bg-primary-surface" : "bg-card",
                  )}
                >
                  <PropImage name={propForCategory(c.default_name)} className="size-24" />
                  {categoryName(c, lang)}
                  {on && (
                    <span className="absolute end-2 top-2 grid size-8 place-items-center rounded-full bg-primary text-primary-foreground">
                      <Check className="size-5" weight="bold" />
                    </span>
                  )}
                </button>
              );
            })}
        </div>
      )}

      {current === "where" && (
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
              ) : place.latitude !== null ? (
                <Check />
              ) : (
                <MapPin />
              )}
              {t(place.latitude !== null ? "new_here_ok" : "new_here")}
            </Button>
            <Problem message={lost ? "new_here_error" : null} />
          </div>
          <SelectField
            label={t("new_city")}
            value={place.city}
            onChange={(city) => setPlace((p) => ({ ...p, city }))}
            options={asOptions(citiesFor(place.countryCode).map((c) => c.en))}
            search
            allowOther
            className="h-14 text-lg"
          />
          <label className="block">
            <span className="mb-2 block text-lg font-semibold">{t("new_address")}</span>
            <input
              className="field h-14 text-lg"
              autoComplete="street-address"
              maxLength={200}
              value={place.address}
              onChange={(e) => setPlace((p) => ({ ...p, address: e.target.value }))}
            />
          </label>
          <Suspense fallback={<div className="h-80 rounded-3xl bg-secondary" />}>
            <MapPinPicker
              value={
                place.latitude !== null && place.longitude !== null
                  ? { lat: place.latitude, lng: place.longitude }
                  : null
              }
              onChange={(at) => setPlace((p) => ({ ...p, latitude: at.lat, longitude: at.lng }))}
              address={[place.address, place.city].filter(Boolean).join(", ")}
              countryCode={place.countryCode}
            />
          </Suspense>
          <PhoneField
            id="salon-phone"
            large
            value={phone}
            onChange={setPhone}
            label={t("phone")}
            hint=""
          />
          {!user.email && (
            <TextInput
              label={t("team_email")}
              type="email"
              dir="ltr"
              autoComplete="email"
              value={email}
              onChange={setEmail}
            />
          )}
        </>
      )}

      {current === "photo" && (
        <>
          <ImageDrop label={t("new_logo")} file={logo} onChange={setLogo} />
          <ImageDrop label={t("new_cover")} file={cover} onChange={setCover} aspect="wide" />
        </>
      )}

      {current === "hours" && (
        <>
          <div className="grid grid-cols-2 gap-3">
            {(
              [
                ["from", opensAt, setOpensAt],
                ["to", closesAt, setClosesAt],
              ] as const
            ).map(([key, value, change]) => (
              <SelectField
                key={key}
                label={t(key)}
                value={value}
                onChange={change}
                options={asOptions(timeList(value))}
                className="h-16 text-xl tabular-nums"
              />
            ))}
          </div>
          <label className="flex min-h-13 items-center gap-3 text-lg">
            <input
              type="checkbox"
              checked={terms}
              onChange={(e) => setTerms(e.target.checked)}
              className="size-7 shrink-0 accent-primary"
            />
            <span>
              {t("new_terms")}{" "}
              <Link to="/terms" target="_blank" className="font-semibold underline">
                {t("new_terms_link")}
              </Link>
            </span>
          </label>
        </>
      )}

      <ActionBar className="-mx-5 px-5">
        <Problem message={problem} />
        <Button type="submit" variant="lime" size="lg" className="w-full" disabled={busy}>
          {busy && <Loader className="animate-spin" />}
          {t(step < STEPS.length - 1 ? "new_next" : "new_create")}
        </Button>
      </ActionBar>
    </form>
  );
}
