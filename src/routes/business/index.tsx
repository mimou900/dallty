import type { ReactNode } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";

import wordmarkUrl from "@/assets/dallty-wordmark.webp";
import { Bell, Check } from "@/components/icons";
import { Footer } from "@/components/shared/footer/footer";
import { LanguageSwitcher } from "@/components/shared/language-switcher";
import { PropImage, type PropName } from "@/components/shared/prop-image";
import { Questions } from "@/components/shared/questions";
import { ThreeSteps } from "@/components/shared/three-steps";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { formatMoney } from "@/lib/countries";
import { dirFor, useLocale } from "@/lib/i18n";
import { useTranslation } from "@/lib/i18n/hooks";
import { cn } from "@/lib/utils";

const TITLE = "Dallty for salons: online bookings, calendar and team";
const DESCRIPTION =
  "Take bookings day and night, keep your calendar, team and payments on your phone. For salons, barbers and spas in Algeria.";

export const Route = createFileRoute("/business/")({
  staleTime: 5 * 60 * 1000,
  // The prices come from the database, so this page never says something else than the bill.
  loader: async () => {
    const { data } = await supabase
      .from("subscription_plans")
      .select("plan_key, name, name_ar, monthly_price, currency, staff_limit, trial_duration_days")
      .eq("is_active", true)
      .order("sort_order");
    return { plans: data ?? [] };
  },
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:image", content: "https://www.dallty.com/landing/salon.webp" },
    ],
  }),
  component: ForSalons,
});

const FEATURES: { key: "team" | "money" | "clients" | "page"; prop: PropName; look: string }[] = [
  { key: "team", prop: "team", look: "bg-secondary md:col-span-2" },
  { key: "money", prop: "paid", look: "bg-pink-soft md:col-span-3" },
  { key: "clients", prop: "clients", look: "bg-secondary md:col-span-3" },
  { key: "page", prop: "opening", look: "bg-lime-subtle md:col-span-2" },
];

/** For salons and professionals: what Dallty does for them, what it costs, how to start. */
function ForSalons() {
  const { lang } = useLocale();
  const { t } = useTranslation(["landing", "common"]);
  const { t: td } = useTranslation("desk");
  const { plans } = Route.useLoaderData();
  const freeDays = Math.max(0, ...plans.map((p) => p.trial_duration_days));
  const trial = freeDays > 0 && t("trial", { v1: freeDays });

  return (
    <div dir={dirFor(lang)} className="min-h-dvh overflow-x-clip bg-background">
      <section className="relative isolate flex min-h-[min(44rem,100svh)] flex-col overflow-hidden bg-(--hero) text-white">
        <picture>
          <source
            media="(min-width: 640px)"
            width={1600}
            height={1104}
            type="image/avif"
            srcSet="/landing/salon.avif"
          />
          <source
            media="(min-width: 640px)"
            width={1600}
            height={1104}
            type="image/webp"
            srcSet="/landing/salon.webp"
          />
          <source type="image/avif" srcSet="/landing/salon-phone.avif" />
          <img
            src="/landing/salon-phone.webp"
            alt=""
            width={830}
            height={1104}
            fetchPriority="high"
            className="absolute inset-0 -z-20 size-full object-cover"
          />
        </picture>
        <div
          aria-hidden
          className="absolute inset-0 -z-10 bg-linear-to-t from-[#06291f] from-15% via-[#06291f]/75 to-[#06291f]/30 lg:bg-linear-to-r lg:rtl:bg-linear-to-l"
        />

        <header className="mx-auto flex w-full max-w-7xl items-center justify-between gap-3 px-4 pt-4 sm:px-6">
          <Link to="/" className="flex min-h-11 items-center rounded-2xl bg-white px-3">
            <img src={wordmarkUrl} alt="Dallty" className="h-7 w-auto object-contain" />
          </Link>
          <div className="flex items-center gap-2">
            <div className="text-foreground">
              <LanguageSwitcher variant="icon" />
            </div>
            <Button variant="secondary" asChild>
              <Link to="/business/login">{t("login")}</Link>
            </Button>
          </div>
        </header>

        <div className="mx-auto grid w-full max-w-7xl flex-1 items-end gap-10 px-4 pb-10 pt-24 sm:px-6 lg:grid-cols-[1.2fr_1fr] lg:items-center lg:py-16">
          <div>
            <h1 className="text-display max-w-[13ch] text-balance">{t("title")}</h1>
            <p className="mt-4 max-w-lg text-pretty text-lg text-white/90 sm:text-xl">{t("sub")}</p>
            <Start trial={trial} proLabel={t("cta_pro")} label={t("cta")} />
          </div>
          <DayOnPhone className="hidden justify-self-center lg:block" />
        </div>
      </section>

      <main className="mx-auto max-w-7xl space-y-20 px-4 py-14 sm:px-6 sm:py-20 lg:space-y-28">
        <section>
          <h2 className="text-h1 max-w-[16ch] text-balance">{t("feat_title")}</h2>
          <div className="mt-6 grid gap-4 md:grid-cols-5 md:gap-5">
            <article className="grid items-end gap-8 overflow-hidden rounded-4xl bg-primary px-6 pt-8 text-primary-foreground sm:px-10 md:col-span-5 md:grid-cols-2">
              <div className="self-center md:pb-8">
                <h3 className="text-h2 max-w-[16ch] text-balance">{t("feat_day")}</h3>
                <p className="mt-3 max-w-md text-pretty text-lg text-white/85">
                  {t("feat_day_sub")}
                </p>
              </div>
              <DayOnPhone className="-mb-24 justify-self-center" />
            </article>
            {FEATURES.map(({ key, prop, look }) => (
              <article
                key={key}
                className={cn("flex flex-col justify-end rounded-4xl p-6 sm:p-8", look)}
              >
                <PropImage name={prop} className="mb-4 size-32 self-end sm:size-44" />
                <h3 className="text-h2 text-balance">{t(`feat_${key}`)}</h3>
                <p className="mt-2 max-w-md text-pretty text-lg text-foreground/80">
                  {t(`feat_${key}_sub`)}
                </p>
              </article>
            ))}
            <article className="flex flex-col items-start gap-x-8 gap-y-4 rounded-4xl border p-6 sm:flex-row sm:items-center sm:p-8 md:col-span-5">
              <PropImage name="calls" className="size-28 sm:size-36" />
              <div>
                <h3 className="text-h2">{t("feat_control")}</h3>
                <p className="mt-2 max-w-2xl text-pretty text-lg text-muted-foreground">
                  {t("feat_control_sub")}
                </p>
              </div>
            </article>
          </div>
        </section>

        <ThreeSteps
          title={t("start_title")}
          steps={[
            { prop: "shop", title: t("start_1"), text: t("start_1_sub") },
            { prop: "price-list", title: t("start_2"), text: t("start_2_sub") },
            { prop: "waiting", title: t("start_3"), text: t("start_3_sub") },
          ]}
        />

        {plans.length > 0 && (
          <section>
            <h2 className="text-h1">{t("plans_title")}</h2>
            <p className="mt-2 text-lg text-muted-foreground">{t("plans_sub")}</p>
            <ul className="mt-6 grid gap-4 md:grid-cols-3 md:gap-5">
              {plans.map((plan) => (
                <li key={plan.plan_key} className="flex flex-col rounded-4xl border bg-card p-6">
                  <h3 className="text-h3">{(lang === "ar" && plan.name_ar) || plan.name}</h3>
                  <p className="mt-3 flex flex-wrap items-baseline gap-x-2">
                    <span className="text-stat">
                      {plan.monthly_price > 0
                        ? formatMoney(plan.monthly_price, plan.currency, lang)
                        : t("plan_free")}
                    </span>
                    {plan.monthly_price > 0 && (
                      <span className="text-muted-foreground">{td("plan_month")}</span>
                    )}
                  </p>
                  <p className="mt-4 flex items-start gap-2 text-lg">
                    <Check aria-hidden className="mt-1 size-5 shrink-0" />
                    {plan.staff_limit
                      ? td("plan_people", { v1: plan.staff_limit })
                      : td("plan_no_limit")}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="relative flex flex-col items-start overflow-hidden rounded-4xl bg-pink-soft p-6 pt-40 sm:p-10 sm:pe-72">
          <PropImage
            name="tools"
            className="absolute end-4 top-2 size-36 sm:end-8 sm:top-1/2 sm:size-60 sm:-translate-y-1/2"
          />
          <h2 className="text-h1 text-balance">{t("pro_title")}</h2>
          <p className="mt-3 max-w-xl text-pretty text-lg">{t("pro_sub")}</p>
          <Button size="lg" className="mt-6" asChild>
            <Link to="/staff/signup">{t("pro_cta")}</Link>
          </Button>
        </section>

        <Questions
          title={t("faq_title")}
          items={([1, 2, 3, 4] as const).map((n) => [t(`faq_${n}`), t(`faq_${n}_a`)])}
        />
      </main>

      <section className="bg-(--hero) px-4 py-16 text-center text-white sm:py-24">
        <h2 className="text-display mx-auto max-w-[14ch] text-balance">{t("end_title")}</h2>
        <div className="flex justify-center">
          <Start trial={trial} label={t("cta")} />
        </div>
      </section>
      <Footer />
    </div>
  );
}

function Start({ label, proLabel, trial }: { label: string; proLabel?: string; trial: ReactNode }) {
  return (
    <div className="mt-7 w-full max-w-lg">
      <div className="flex flex-col gap-3 sm:flex-row sm:justify-center lg:justify-start">
        <Button variant="lime" size="lg" className="sm:flex-1" asChild>
          <Link to="/business/signup">{label}</Link>
        </Button>
        {proLabel && (
          <Button variant="secondary" size="lg" className="sm:flex-1" asChild>
            <Link to="/staff/signup">{proLabel}</Link>
          </Button>
        )}
      </div>
      {trial && <p className="mt-3 font-semibold text-white/90">{trial}</p>}
    </div>
  );
}

const DEMO = [
  { time: "09:30", key: "demo_1", who: "Yanis", look: "bg-secondary" },
  { time: "11:00", key: "demo_2", who: "Lina", look: "bg-pink-soft" },
  { time: "13:30", key: "demo_3", who: "Sarah", look: "bg-lime-subtle", paid: true },
  { time: "15:00", key: "demo_4", who: "Inès", look: "bg-secondary" },
] as const;

/** A drawing of the owner's day, with made-up first names. Decoration only. */
function DayOnPhone({ className }: { className?: string }) {
  const { t } = useTranslation("landing");
  return (
    <div
      aria-hidden
      className={cn(
        "relative w-72 select-none rounded-[2.75rem] bg-[#0b1512] p-2.5 text-start text-foreground shadow-elevation-high",
        className,
      )}
    >
      <div className="h-[29rem] overflow-hidden rounded-[2.2rem] bg-background px-4 pt-7">
        <p className="text-h2">{t("today")}</p>
        <p className="text-muted-foreground">{t("demo_count")}</p>
        <ul className="mt-4 space-y-2">
          {DEMO.map((visit) => (
            <li key={visit.key} className={cn("rounded-2xl p-3", visit.look)}>
              <p className="flex justify-between font-semibold">
                <span>{t(visit.key)}</span>
                <span dir="ltr" className="tabular-nums">
                  {visit.time}
                </span>
              </p>
              <p className="flex justify-between text-sm text-foreground/75">
                <span>{visit.who}</span>
                {"paid" in visit && <span>{t("demo_paid")}</span>}
              </p>
            </li>
          ))}
        </ul>
      </div>
      <div className="absolute -start-10 top-24 hidden w-60 items-center gap-3 rounded-3xl bg-white p-3 shadow-elevation-high sm:flex">
        <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-lime text-lime-foreground">
          <Bell className="size-6" />
        </span>
        <span>
          <span className="block font-semibold leading-tight">{t("demo_new")}</span>
          <span className="text-sm text-muted-foreground">{t("demo_new_sub")}</span>
        </span>
      </div>
    </div>
  );
}
