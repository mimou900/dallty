import { useState, type ReactNode } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";

import wordmarkUrl from "@/assets/dallty-wordmark.webp";
import { Footer } from "@/components/shared/footer/footer";
import { LanguageSwitcher } from "@/components/shared/language-switcher";
import { PropImage, type PropName } from "@/components/shared/prop-image";
import { Questions } from "@/components/shared/questions";
import { ThreeSteps } from "@/components/shared/three-steps";
import { Button } from "@/components/ui/button";
import { FirstMonths } from "@/features/business/components/first-months";
import { SalonPreview } from "@/features/business/components/salon-preview";
import {
  IntervalSwitch,
  PlanCards,
  type Interval,
} from "@/features/subscriptions/components/plan-cards";
import { AllIncluded } from "@/features/subscriptions/components/plan-extras";
import { introOf, lessBy } from "@/features/subscriptions/plan-days";
import { supabase } from "@/integrations/supabase/client";
import { formatMoney } from "@/lib/countries";
import { dirFor, useLocale } from "@/lib/i18n";
import { useTranslation } from "@/lib/i18n/hooks";
import { cn } from "@/lib/utils";
import { picture } from "@/lib/pictures";

const TITLE = "Dallty for salons: online bookings, calendar and team";
const DESCRIPTION =
  "Take bookings day and night, keep your calendar, team and payments on your phone. For salons, barbers and spas in Algeria.";

export const Route = createFileRoute("/business/")({
  staleTime: 5 * 60 * 1000,
  // The prices come from the database, so this page never says something else than the bill.
  loader: async () => {
    const { data } = await supabase
      .from("subscription_plans")
      .select("*")
      .eq("is_active", true)
      .order("sort_order");
    return { plans: (data ?? []).filter((plan) => plan.monthly_price > 0) };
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

const BEST = "professional";

/** For salons and professionals: what Dallty does for them, what it costs, how to start. */
function ForSalons() {
  const { lang } = useLocale();
  const { t } = useTranslation(["landing", "common"]);
  const { t: td } = useTranslation("desk");
  const { plans } = Route.useLoaderData();
  const freeDays = Math.max(0, ...plans.map((p) => p.trial_duration_days));
  const [interval, setInterval] = useState<Interval>("monthly");
  const deal = plans.find((p) => p.plan_key === BEST) ?? plans[0];
  const small = deal && introOf(deal);
  const trial =
    freeDays > 0 && (small ? t("save_free", { v1: freeDays }) : t("trial", { v1: freeDays }));

  return (
    <div dir={dirFor(lang)} className="min-h-dvh overflow-x-clip bg-background">
      <section className="relative isolate flex flex-col overflow-hidden bg-(--hero-salon) text-white lg:min-h-[44rem]">
        {/* Phones: the objects under the words. Desktop: the full scene, words on the empty side. */}
        <picture>
          <source
            media="(min-width: 1024px)"
            width={1960}
            height={874}
            type="image/avif"
            srcSet={picture("/hero/salon-wide.avif")}
          />
          <source
            media="(min-width: 1024px)"
            width={1960}
            height={874}
            type="image/webp"
            srcSet={picture("/hero/salon-wide.webp")}
          />
          <source type="image/avif" srcSet={picture("/hero/salon-tight.avif")} />
          <img
            src={picture("/hero/salon-tight.webp")}
            alt=""
            width={840}
            height={774}
            fetchPriority="high"
            className="absolute bottom-0 end-0 -z-10 h-auto w-full max-w-xl [mask-image:linear-gradient(to_bottom,transparent,black_18%)] lg:inset-0 lg:size-full lg:max-w-none lg:object-cover lg:object-[right_55%] lg:[mask-image:none] rtl:-scale-x-100"
          />
        </picture>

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

        <div className="mx-auto flex w-full max-w-7xl flex-1 items-center px-4 pb-[84vw] pt-10 sm:px-6 sm:pb-[30rem] lg:py-16">
          <div>
            <h1 className="text-display max-w-[13ch] text-balance lg:max-w-[11ch]">{t("title")}</h1>
            <p className="mt-4 max-w-md text-pretty text-lg text-white/90 sm:text-xl">{t("sub")}</p>
            {small && (
              <p className="mt-6 inline-block rounded-2xl bg-pink-soft px-4 py-2.5 text-lg font-semibold text-foreground sm:text-xl">
                {t("save_line", {
                  v1: lessBy(small.price, deal.monthly_price),
                  v2: formatMoney(small.price, deal.currency, lang),
                  v3: formatMoney(deal.monthly_price, deal.currency, lang),
                })}
              </p>
            )}
            <Start trial={trial} proLabel={t("cta_pro")} label={t("cta")} />
          </div>
        </div>
      </section>

      <main className="mx-auto max-w-7xl space-y-20 px-4 py-14 sm:px-6 sm:py-20 lg:space-y-28">
        {small && (
          <FirstMonths plan={deal} intro={small} freeDays={freeDays}>
            <Button variant="lime" size="lg" className="w-full" asChild>
              <Link to="/business/signup">{t("cta")}</Link>
            </Button>
          </FirstMonths>
        )}

        <SalonPreview />

        <section>
          <h2 className="text-h1 max-w-[16ch] text-balance">{t("feat_title")}</h2>
          <div className="mt-6 grid gap-4 md:grid-cols-5 md:gap-5">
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
            <div className="mt-6 space-y-6">
              <IntervalSwitch plans={plans} value={interval} onChange={setInterval} />
              <PlanCards
                plans={plans}
                interval={interval}
                intro
                best={BEST}
                bestLabel={td("plan_best_new")}
              >
                {(_, isBest) => (
                  <Button variant={isBest ? "lime" : "outline"} size="lg" asChild>
                    <Link to="/business/signup">
                      {freeDays > 0 ? t("plan_try", { v1: freeDays }) : t("cta")}
                    </Link>
                  </Button>
                )}
              </PlanCards>
              <AllIncluded />
            </div>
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
      {trial && <p className="mt-4 text-balance text-lg font-semibold">{trial}</p>}
    </div>
  );
}
