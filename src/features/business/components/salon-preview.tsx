import { useEffect, useRef, useState } from "react";

import { Bell, CalendarDays, ChartBar, Check, Users } from "@/components/icons";
import { formatMoney } from "@/lib/countries";
import { useLocale } from "@/lib/i18n";
import { useTranslation } from "@/lib/i18n/hooks";
import { cn } from "@/lib/utils";

const VISITS = [
  { time: "09:30", key: "demo_1", who: "Yanis", look: "bg-secondary" },
  { time: "11:00", key: "demo_2", who: "Lina", look: "bg-pink-soft" },
  { time: "13:30", key: "demo_3", who: "Sarah", look: "bg-lime-subtle", paid: true },
  { time: "15:00", key: "demo_4", who: "Inès", look: "bg-secondary" },
] as const;

const TOPICS = [
  { key: "new", icon: Bell },
  { key: "today", icon: CalendarDays },
  { key: "money", icon: ChartBar },
  { key: "clients", icon: Users },
] as const;

function Phone({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div
      aria-hidden
      className={cn(
        "relative w-72 select-none rounded-[2.75rem] bg-[#0b1512] p-2.5 text-start text-foreground shadow-elevation-high",
        className,
      )}
    >
      <div className="h-[29rem] overflow-hidden rounded-[2.2rem] bg-background px-4 pt-7">
        {children}
      </div>
    </div>
  );
}

function Day() {
  const { t } = useTranslation("landing");
  return (
    <>
      <p className="text-h2">{t("today")}</p>
      <p className="text-muted-foreground">{t("demo_count")}</p>
      <ul className="mt-4 space-y-2">
        {VISITS.map((visit, i) => (
          <li
            key={visit.key}
            className={cn("animate-fade-up rounded-2xl p-3", visit.look)}
            style={{ animationDelay: `${i * 90}ms` }}
          >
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
    </>
  );
}

function NewBooking() {
  const { t } = useTranslation("landing");
  const { t: td } = useTranslation("desk");
  const { lang } = useLocale();
  return (
    <>
      <p className="flex animate-fade-up items-center gap-3 rounded-2xl bg-primary p-3 text-primary-foreground">
        <Bell className="demand-icon size-7 shrink-0" weight="fill" />
        <span className="font-semibold leading-tight">{t("demo_new")}</span>
      </p>
      <div
        className="mt-3 animate-fade-up rounded-3xl border bg-card p-4"
        style={{ animationDelay: "350ms" }}
      >
        <p className="flex items-center justify-between gap-2">
          <span className="text-h3">Lina</span>
          <span className="rounded-full bg-pink-soft px-2.5 py-0.5 text-sm font-semibold">
            {td("tag_loyal")}
          </span>
        </p>
        <p className="mt-3 text-lg font-semibold">{t("demo_2")}</p>
        <p>{t("demo_new_sub")}</p>
        <p className="mt-1 font-semibold">{formatMoney(4500, "DZD", lang)}</p>
        <p className="mt-1 flex items-center gap-1.5 text-sm">
          <Check className="size-4" /> {t("demo_paid")}
        </p>
        <p className="mt-4 grid min-h-12 place-items-center rounded-2xl bg-primary font-semibold text-primary-foreground">
          {td("accept")}
        </p>
        <p className="mt-2 grid min-h-12 place-items-center rounded-2xl border font-semibold">
          {td("refuse")}
        </p>
      </div>
    </>
  );
}

function Money() {
  const { t } = useTranslation("landing");
  const { t: td } = useTranslation("desk");
  const { lang } = useLocale();
  const say = (amount: number) => formatMoney(amount, "DZD", lang);
  return (
    <>
      <p className="text-h3">{td("money_week")}</p>
      <p className="text-stat">{say(86000)}</p>
      <div className="mt-4 flex h-32 items-end gap-2">
        {[45, 60, 38, 72, 88, 100, 54].map((height, i) => (
          <span
            key={i}
            className={cn(
              "flex-1 animate-fade-up rounded-t-lg",
              height === 100 ? "bg-primary" : "bg-primary-surface",
            )}
            style={{ height: `${height}%`, animationDelay: `${i * 60}ms` }}
          />
        ))}
      </div>
      <dl className="mt-4 space-y-2">
        {(
          [
            [t("show_cash"), 52000],
            [t("show_online"), 34000],
            [td("money_team_share"), 31000],
          ] as const
        ).map(([label, amount]) => (
          <div
            key={label}
            className="flex min-h-12 items-center justify-between rounded-2xl bg-secondary px-3"
          >
            <dt>{label}</dt>
            <dd className="font-semibold">{say(amount)}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}

function Clients() {
  const { t } = useTranslation("desk");
  return (
    <>
      <p className="text-h2">{t("nav_clients")}</p>
      <ul className="mt-4 space-y-2">
        {(
          [
            ["Lina", 12, "tag_loyal", "bg-pink-soft"],
            ["Yanis", 6, "tag_regular", "bg-lime-subtle"],
            ["Sarah", 1, "tag_new", "bg-secondary"],
            ["Amine", 3, "tag_absent", "bg-secondary"],
          ] as const
        ).map(([name, visits, tag, look], i) => (
          <li
            key={name}
            className="flex animate-fade-up items-center gap-3 rounded-2xl border p-3"
            style={{ animationDelay: `${i * 90}ms` }}
          >
            <span className="grid size-11 shrink-0 place-items-center rounded-full bg-primary-surface font-semibold text-primary">
              {name[0]}
            </span>
            <span className="min-w-0">
              <span className="flex flex-wrap items-center gap-x-2">
                <span className="font-semibold">{name}</span>
                <span className={cn("rounded-full px-2 text-sm font-semibold", look)}>
                  {t(tag)}
                </span>
              </span>
              <span className="block text-sm text-muted-foreground">
                {t("visits", { v1: visits })}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}

const SCREENS = { new: NewBooking, today: Day, money: Money, clients: Clients };

/**
 * What an owner gets, shown on the phone they will hold. The card stays in place while the page
 * scrolls past it, and each stretch of scrolling shows the next screen: nobody has to tap. A tap
 * scrolls to that stretch, so the page and the phone always agree.
 */
export function SalonPreview() {
  const { t } = useTranslation("landing");
  const [step, setStep] = useState(0);
  const stretches = useRef<HTMLDivElement>(null);
  const Screen = SCREENS[TOPICS[step].key];

  useEffect(() => {
    const parts = [...(stretches.current?.children ?? [])];
    // The one crossing the middle of the screen.
    const observer = new IntersectionObserver(
      (entries) => {
        const here = entries.find((entry) => entry.isIntersecting);
        if (here) setStep(parts.indexOf(here.target));
      },
      { rootMargin: "-50% 0px -50% 0px" },
    );
    parts.forEach((part) => observer.observe(part));
    return () => observer.disconnect();
  }, []);

  const go = (i: number) =>
    stretches.current?.children[i].scrollIntoView({
      block: "center",
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    });

  return (
    <section className="relative h-[280svh] lg:h-[300svh]">
      <div
        ref={stretches}
        aria-hidden
        className="absolute inset-x-0 inset-y-[50svh] grid grid-rows-4"
      >
        {TOPICS.map(({ key }) => (
          <div key={key} />
        ))}
      </div>

      <div className="sticky top-[max(0.75rem,calc(50svh-22rem))] flex h-[min(calc(100svh-1.5rem),44rem)] flex-col gap-5 overflow-hidden rounded-4xl bg-primary px-4 pt-6 text-primary-foreground sm:px-10 lg:grid lg:grid-cols-[1.2fr_1fr] lg:gap-8 lg:pt-0">
        <div className="lg:self-center">
          <h2 className="text-h1 max-w-[16ch] text-balance px-2 sm:px-0">{t("show_title")}</h2>
          <ul className="mt-4 grid lg:mt-5 lg:gap-2">
            {TOPICS.map(({ key, icon: Icon }, i) => {
              const on = step === i;
              return (
                // On a phone the lines share one place, as high as the longest: nothing below moves.
                <li key={key} className={cn("max-lg:[grid-area:1/1]", !on && "max-lg:invisible")}>
                  <button
                    type="button"
                    aria-current={on ? "step" : undefined}
                    onClick={() => go(i)}
                    className={cn(
                      "flex w-full items-center gap-4 rounded-3xl p-3 text-start transition-colors duration-300",
                      on ? "bg-white text-foreground" : "hover:bg-white/10",
                    )}
                  >
                    <span
                      className={cn(
                        "grid size-12 shrink-0 place-items-center rounded-2xl transition-colors duration-300",
                        on ? "bg-primary text-primary-foreground" : "bg-white/15",
                      )}
                    >
                      <Icon aria-hidden className="size-6" />
                    </span>
                    <span>
                      <span className="block text-lg font-semibold leading-tight">
                        {t(`show_${key}`)}
                      </span>
                      <span className="mt-1 block text-pretty">{t(`show_${key}_sub`)}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          {/* On a phone only one line is shown: these say how many there are. */}
          <div className="mt-3 flex gap-2 px-2 lg:hidden">
            {TOPICS.map(({ key }, i) => (
              <button
                key={key}
                type="button"
                aria-label={t(`show_${key}`)}
                aria-current={step === i ? "step" : undefined}
                onClick={() => go(i)}
                className="flex min-h-11 flex-1 items-center"
              >
                <span
                  className={cn(
                    "h-1.5 w-full rounded-full transition-colors duration-300",
                    i <= step ? "bg-lime" : "bg-white/25",
                  )}
                />
              </button>
            ))}
          </div>
        </div>

        <div className="relative min-h-0 flex-1 self-center lg:flex-none lg:self-end lg:justify-self-center">
          <Phone>
            <div key={step}>
              <Screen />
            </div>
          </Phone>
          <span className="absolute -end-3 -top-3 rounded-full bg-white px-3 py-1 text-sm font-semibold text-foreground shadow-soft">
            {t("show_example")}
          </span>
        </div>
      </div>
    </section>
  );
}
