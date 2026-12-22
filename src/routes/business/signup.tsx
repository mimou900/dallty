import { useEffect, useState, type FormEvent } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import type { User } from "@supabase/supabase-js";
import { ArrowLeft, Check, Loader2, MapPin } from "lucide-react";
import { useQuery } from "@tanstack/react-query";

import { Problem, TextInput } from "@/components/admin/form-parts";
import { AccountGate, type AccountProfile } from "@/components/dallty/account-gate";
import { ImageDrop } from "@/components/dallty/image-drop";
import { PhoneField } from "@/components/dallty/phone-field";
import { PlacesAutocomplete, type PlaceResult } from "@/components/dallty/places-autocomplete";
import { PropImage, propForCategory } from "@/components/dallty/prop-image";
import { SimplePage } from "@/components/dallty/simple-page";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { supabase } from "@/integrations/supabase/client";
import { citiesFor } from "@/lib/arab-cities";
import { registerBusiness } from "@/lib/business.functions";
import { businessDetailsSchema } from "@/lib/business-schema";
import { HALF_HOURS } from "@/lib/desk-date";
import { useLocale } from "@/lib/i18n";
import { useTranslation } from "@/lib/i18n/hooks";
import type { NamespaceKeyMap } from "@/lib/i18n/keys.gen";
import { isValidNational, splitE164, toE164 } from "@/lib/phone";
import {
  getCountryByCode,
  getDefaultCountry,
  translate,
  useCategories,
  useCountries,
} from "@/lib/reference-data";
import { uploadAndSign } from "@/lib/storage";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/business/signup")({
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
    <SimplePage prop="shop">
      <AccountGate title={t("new_phone")} returnTo="/business/signup">
        {(user, profile) => <NewSalon user={user} profile={profile} />}
      </AccountGate>
    </SimplePage>
  );
}

const STEPS = ["name", "type", "where", "photo", "hours"] as const;

function NewSalon({ user, profile }: { user: User; profile: AccountProfile }) {
  const { t } = useTranslation("desk");
  const { lang } = useLocale();
  const navigate = useNavigate();
  const categories = useCategories();
  const countries = useCountries();
  const [step, setStep] = useState(0);
  const [problem, setProblem] = useState<DeskKey | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  const [name, setName] = useState("");
  const [types, setTypes] = useState<string[]>([]);
  const [place, setPlace] = useState({
    countryCode: getDefaultCountry().iso_code,
    city: "",
    district: "",
    address: "",
    postalCode: "",
    mapsUrl: "",
    latitude: null as number | null,
    longitude: null as number | null,
  });
  const [locating, setLocating] = useState(false);
  const [lost, setLost] = useState(false);
  const [phone, setPhone] = useState(() => splitE164(profile.phone));
  const [email, setEmail] = useState(user.email ?? "");
  const [logo, setLogo] = useState<File | null>(null);
  const [cover, setCover] = useState<File | null>(null);
  const [opensAt, setOpensAt] = useState("09:00");
  const [closesAt, setClosesAt] = useState("19:00");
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

  function applyPlace(found: PlaceResult) {
    setPlace((p) => ({
      countryCode: (countries.data ?? []).some((c) => c.iso_code === found.countryCode)
        ? found.countryCode
        : p.countryCode,
      city: found.city || p.city,
      district: found.district || p.district,
      address: found.address || p.address,
      postalCode: found.postalCode || p.postalCode,
      mapsUrl: found.mapsUrl || p.mapsUrl,
      latitude: found.latitude ?? p.latitude,
      longitude: found.longitude ?? p.longitude,
    }));
  }

  /** Barbers usually do this from the shop: the phone knows the exact place. */
  function locate() {
    setLost(false);
    if (!navigator.geolocation) return setLost(true);
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setPlace((p) => ({ ...p, latitude: coords.latitude, longitude: coords.longitude }));
        setLocating(false);
      },
      () => {
        setLost(true);
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 15_000 },
    );
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    const missing = missingIn(step);
    setProblem(missing);
    if (missing) return;
    if (step < STEPS.length - 1) {
      setStep(step + 1);
      window.scrollTo({ top: 0 });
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
            businessType: types[0],
            categories: types,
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
        <PropImage name="celebrate" className="size-52" />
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
      type: "new_type",
      where: "new_where",
      photo: "new_photo",
      hours: "new_hours",
    } as const
  )[current];

  return (
    <form noValidate onSubmit={submit} className="space-y-6">
      <div>
        <div className="flex min-h-11 items-center gap-3">
          {step > 0 && (
            <button
              type="button"
              aria-label={t("back")}
              disabled={busy}
              onClick={() => {
                setProblem(null);
                setStep(step - 1);
              }}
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

      {current === "type" && (
        <div className="grid grid-cols-2 gap-3">
          {(categories.data ?? []).map((c) => {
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
                  on ? "border-primary bg-pink-soft" : "border-transparent bg-secondary",
                )}
              >
                <PropImage name={propForCategory(c.default_name)} className="size-24" />
                {translate(c, lang)}
                {on && (
                  <span className="absolute end-2 top-2 grid size-8 place-items-center rounded-full bg-primary text-primary-foreground">
                    <Check className="size-5" strokeWidth={3} />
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
                <Loader2 className="animate-spin" />
              ) : place.latitude !== null ? (
                <Check />
              ) : (
                <MapPin />
              )}
              {t(place.latitude !== null ? "new_here_ok" : "new_here")}
            </Button>
            <Problem message={lost ? "new_here_error" : null} />
          </div>
          <label className="block">
            <span className="mb-2 block text-lg font-semibold">{t("new_city")}</span>
            <input
              list="salon-cities"
              autoComplete="address-level2"
              value={place.city}
              onChange={(e) => setPlace({ ...place, city: e.target.value })}
              className="field h-14 text-lg"
            />
            <datalist id="salon-cities">
              {citiesFor(place.countryCode).map((c) => (
                <option key={c.en} value={c.en} />
              ))}
            </datalist>
          </label>
          <label className="block">
            <span className="mb-2 block text-lg font-semibold">{t("new_address")}</span>
            <PlacesAutocomplete
              className="field h-14 text-lg"
              placeholder=""
              value={place.address}
              onChange={(address) => setPlace((p) => ({ ...p, address }))}
              onSelect={applyPlace}
            />
          </label>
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
              <label key={key} className="text-lg font-semibold">
                {t(key)}
                <select
                  value={value}
                  onChange={(e) => change(e.target.value)}
                  className="field mt-2 h-16 text-xl"
                >
                  {HALF_HOURS.map((h) => (
                    <option key={h}>{h}</option>
                  ))}
                </select>
              </label>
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

      <Problem message={problem} />
      <Button type="submit" variant="lime" size="lg" className="w-full" disabled={busy}>
        {busy && <Loader2 className="animate-spin" />}
        {t(step < STEPS.length - 1 ? "new_next" : "new_create")}
      </Button>
    </form>
  );
}
