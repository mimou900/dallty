import { Suspense, useEffect, useState, type FormEvent } from "react";
import { lazyMap } from "@/lib/lazy-map";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import type { User } from "@supabase/supabase-js";
import { ArrowLeft, Check, Loader, Man, MapPin, Woman } from "@/components/icons";
import { useQuery } from "@tanstack/react-query";

import { Problem, TextInput } from "@/features/desk/components/form-parts";
import { AccountGate, type AccountProfile } from "@/features/auth/components/account-gate";
import { FieldProblem, Star } from "@/components/shared/field-label";
import { ImageDrop } from "@/components/shared/image-drop";
import { PhoneField } from "@/components/shared/phone-field";
import { PropImage, propForCategory } from "@/components/shared/prop-image";
import { SimplePage } from "@/components/shared/simple-page";
import { ActionBar } from "@/components/ui/action-bar";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth/use-auth";
import { useHere } from "@/hooks/use-here";
import { useMissing } from "@/hooks/use-missing";
import { saveProblem } from "@/features/desk/save-problem";
import { supabase } from "@/integrations/supabase/client";
import { PlaceFields } from "@/features/business/components/place-fields";
import { registerBusiness } from "@/features/business/api/business.functions";
import { categorySuits, type Audience } from "@/features/business/audience";
import { businessDetailsSchema, businessTypeFor } from "@/features/business/business-schema";
import { newWeek, Week, type Hours } from "@/features/desk/components/opening-hours-editor";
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
    area: string;
    area_ar: string;
    address: string;
    postalCode: string;
    mapsUrl: string;
    latitude: number | null;
    longitude: number | null;
  };
  phone: { countryCode: string; national: string };
  email: string;
  week: Hours[];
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
  const missing = useMissing<DeskKey>();
  /** The message under a field, once they tried to go on without it. */
  const say = (field: string) => {
    const wrong = missing.problem(field);
    return <FieldProblem>{wrong && t(wrong)}</FieldProblem>;
  };
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  const [name, setName] = useState(saved.name ?? "");
  const [who, setWho] = useState<Audience | null>(saved.who ?? null);
  const [types, setTypes] = useState<string[]>(saved.types ?? []);
  const [place, setPlace] = useState<Draft["place"]>({
    countryCode: getDefaultCountry().iso_code,
    city: "",
    district: "",
    area: "",
    area_ar: "",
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
  const [week, setWeek] = useState(saved.week ?? newWeek);
  const open = week.filter((day) => !day.is_closed);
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

  /** What each question needs, in the order of the page. */
  function rulesOf(index: number): Parameters<typeof missing.check>[0] {
    switch (STEPS[index]) {
      case "name":
        return [["name", name.trim().length < 2 && "new_need_name"]];
      case "who":
        return [["who", !who && "new_need_who"]];
      case "type":
        return [["type", !types.length && "new_need_type"]];
      case "where":
        return [
          ["city", (place.city.trim().length < 2 || !place.area) && "new_need_city"],
          ["address", place.address.trim().length < 4 && "new_need_address"],
          ["phone", !isValidNational(dial, phone.national) && "need_phone"],
          ["email", !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim()) && "new_need_email"],
        ];
      case "photo":
        return [["logo", !logo && "new_need_photo"]];
      default:
        return [
          ["week", !open.length && "new_need_hours"],
          ["terms", !terms && "new_need_terms"],
        ];
    }
  }

  // Never past a question that still needs an answer, whatever the address says.
  const blocked = STEPS.findIndex(
    (_, index) => index < asked && rulesOf(index).some(([, wrong]) => wrong),
  );
  const step = Math.min(blocked < 0 ? asked : blocked, STEPS.length - 1);

  useEffect(() => {
    if (done) return;
    const draft: Draft = { name, who, types, place, phone, email, week };
    try {
      sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ userId: user.id, draft }));
    } catch {
      // Private browsing without storage: the form works, it is only not remembered.
    }
  }, [done, user.id, name, who, types, place, phone, email, week]);

  useEffect(() => setProblem(null), [step]);

  /** Barbers usually do this from the shop: the phone knows the exact place. */
  const { locating, lost, locate } = useHere((at) => setPlace((p) => ({ ...p, ...at })));

  /** Photos travel while the rest is being filled in: creating the salon then takes a moment. */
  function sendNow(file: File | null) {
    if (file) void uploadAndSign("business-media", user.id, file).catch(() => {});
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setProblem(null);
    if (!missing.check(rulesOf(step))) return;
    if (step < STEPS.length - 1) {
      void navigate({ to: "/business/signup", search: { step: step + 2 } });
      return;
    }

    setBusy(true);
    try {
      // Usually sent already, while the hours were being chosen.
      const [logoUrl, coverUrl] = await Promise.all([
        uploadAndSign("business-media", user.id, logo!),
        cover ? uploadAndSign("business-media", user.id, cover) : "",
      ]).catch(() => {
        throw new Error("PHOTO");
      });
      const country = getCountryByCode(place.countryCode) ?? getDefaultCountry();
      await registerBusiness({
        data: {
          userId: user.id,
          business: businessDetailsSchema.parse({
            ...place,
            areaAr: place.area_ar,
            name,
            businessType: businessTypeFor(types[0]),
            categories: types,
            audience: who ?? undefined,
            businessEmail: email,
            businessPhone: toE164(dial, phone.national),
            country: country.default_name,
            opensAt: open[0].opens_at,
            closesAt: open[0].closes_at,
            hours: week,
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
      setProblem(saveProblem(err));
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
              disabled={busy}
              onClick={() =>
                void navigate({
                  to: "/business/signup",
                  search: { step: step > 1 ? step : undefined },
                  replace: true,
                })
              }
              className="press inline-flex min-h-12 items-center gap-1.5 rounded-full bg-secondary pe-4 ps-3 font-semibold"
            >
              <ArrowLeft className="size-5 rtl:rotate-180" weight="bold" />
              {tm("back_word")}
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
        <h1 className="mt-5 text-balance text-h1">
          {t(title)}
          {/* The questions with several fields say it on each of them. */}
          {["name", "who", "type"].includes(current) && <Star />}
        </h1>
        {current === "type" && <p className="mt-1 text-lg">{t("new_type_help")}</p>}
      </div>

      {current === "name" && (
        <div data-field="name">
          <input
            autoFocus
            aria-label={t(title)}
            autoComplete="organization"
            maxLength={120}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              missing.clear("name");
            }}
            className="field h-16 text-xl"
          />
          {say("name")}
        </div>
      )}

      {current === "who" && (
        <div className="grid gap-3" data-field="who">
          {(["women", "men", "both"] as const).map((side) => (
            <button
              key={side}
              type="button"
              aria-pressed={who === side}
              onClick={() => {
                setWho(side);
                missing.clear("who");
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
          {say("who")}
        </div>
      )}

      {current === "type" && (
        <div className="grid grid-cols-2 gap-3" data-field="type">
          <div className="col-span-2 empty:hidden">{say("type")}</div>
          {categories.isPending && (
            <Loader aria-hidden className="col-span-2 mx-auto my-8 size-8 animate-spin" />
          )}
          {(categories.data ?? [])
            .filter((c) => categorySuits(c.default_name, who ?? "both"))
            .map((c) => {
              const on = types.includes(c.default_name);
              return (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => {
                    missing.clear("type");
                    setTypes(
                      on ? types.filter((x) => x !== c.default_name) : [...types, c.default_name],
                    );
                  }}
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
          <div data-field="city" className="scroll-mt-24">
            <PlaceFields
              required
              countryCode={place.countryCode}
              value={place}
              onChange={(at) => {
                setPlace((p) => ({ ...p, ...at }));
                missing.clear("city");
              }}
            />
            {say("city")}
          </div>
          <label className="block scroll-mt-24" data-field="address">
            <span className="mb-2 block text-lg font-semibold">
              {t("new_address")}
              <Star />
            </span>
            <input
              className="field h-14 text-lg"
              autoComplete="street-address"
              maxLength={200}
              value={place.address}
              onChange={(e) => {
                setPlace((p) => ({ ...p, address: e.target.value }));
                missing.clear("address");
              }}
            />
            {say("address")}
          </label>
          <Suspense fallback={<div className="h-80 rounded-3xl bg-secondary" />}>
            <MapPinPicker
              value={
                place.latitude !== null && place.longitude !== null
                  ? { lat: place.latitude, lng: place.longitude }
                  : null
              }
              onChange={(at) => setPlace((p) => ({ ...p, latitude: at.lat, longitude: at.lng }))}
              address={[place.address, place.area, place.city].filter(Boolean).join(", ")}
              countryCode={place.countryCode}
            />
          </Suspense>
          <div data-field="phone" className="scroll-mt-24">
            <PhoneField
              id="salon-phone"
              large
              required
              value={phone}
              onChange={(next) => {
                setPhone(next);
                missing.clear("phone");
              }}
              label={t("phone")}
              hint=""
            />
            {say("phone")}
          </div>
          {!user.email && (
            <TextInput
              label={t("team_email")}
              type="email"
              dir="ltr"
              autoComplete="email"
              field="email"
              required
              problem={missing.problem("email")}
              value={email}
              onChange={(next) => {
                setEmail(next);
                missing.clear("email");
              }}
            />
          )}
        </>
      )}

      {current === "photo" && (
        <>
          <div data-field="logo" className="scroll-mt-24">
            <ImageDrop
              required
              label={t("new_logo")}
              file={logo}
              onChange={(file) => {
                setLogo(file);
                sendNow(file);
                missing.clear("logo");
              }}
            />
            {say("logo")}
          </div>
          <ImageDrop
            label={t("new_cover")}
            file={cover}
            onChange={(file) => {
              setCover(file);
              sendNow(file);
            }}
            shape="wide"
          />
        </>
      )}

      {current === "hours" && (
        <>
          <div data-field="week" className="scroll-mt-24">
            <Week
              week={week}
              onChange={(next) => {
                setWeek(next);
                missing.clear("week");
              }}
            />
            {say("week")}
          </div>
          <div
            data-field="terms"
            className={cn(
              "scroll-mt-24 rounded-2xl border p-4",
              missing.problem("terms") && "border-destructive",
            )}
          >
            <label className="flex min-h-13 items-center gap-3 text-lg">
              <input
                type="checkbox"
                checked={terms}
                onChange={(e) => {
                  setTerms(e.target.checked);
                  missing.clear("terms");
                }}
                className="size-7 shrink-0 accent-primary"
              />
              <span>
                {t("new_terms")}{" "}
                <Link to="/terms" target="_blank" className="font-semibold underline">
                  {t("new_terms_link")}
                </Link>
                <Star />
              </span>
            </label>
            {say("terms")}
          </div>
        </>
      )}

      <ActionBar className="-mx-5 px-5">
        <Problem message={problem} />
        <Button type="submit" variant="lime" size="lg" className="w-full" disabled={busy}>
          {busy && <Loader className="animate-spin" />}
          {t(busy ? "new_creating" : step < STEPS.length - 1 ? "new_next" : "new_create")}
        </Button>
      </ActionBar>
    </form>
  );
}
