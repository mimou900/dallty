import { useState, type ReactNode } from "react";
import { Check, Loader } from "@/components/icons";

import { FieldProblem, Star } from "@/components/shared/field-label";
import { PropImage, type PropName } from "@/components/shared/prop-image";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useTranslation } from "@/lib/i18n/hooks";
import type { NamespaceKeyMap } from "@/lib/i18n/keys.gen";
import { confirmed } from "@/lib/ask";
import { cn } from "@/lib/utils";
import { SelectField } from "@/components/shared/select-field";

type DeskKey = NamespaceKeyMap["desk"];

/** A big button that is on or off. */
export function Choice({
  on,
  onClick,
  children,
  className,
}: {
  on: boolean;
  onClick: () => void;
  children: ReactNode;
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "press flex min-h-13 items-center gap-2 rounded-2xl border px-4 text-start font-semibold",
        on ? "border-primary bg-primary text-primary-foreground" : "bg-card",
        className,
      )}
    >
      {children}
    </button>
  );
}

type FieldState = {
  /** Its name in `useMissing`, so the page can go to it. */
  field?: string;
  required?: boolean;
  problem?: DeskKey | null;
};

function FieldProblemOf({ problem }: { problem?: DeskKey | null }) {
  const { t } = useTranslation("desk");
  return <FieldProblem>{problem && t(problem)}</FieldProblem>;
}

/** A question with several possible answers. */
export function Choices<T extends string>({
  legend,
  options,
  value,
  onToggle,
  field,
  required,
  problem,
}: {
  legend: string;
  options: { value: T; label: string }[];
  value: readonly T[];
  onToggle: (value: T) => void;
} & FieldState) {
  return (
    <fieldset data-field={field} className="scroll-mt-24">
      <legend className="mb-2 text-lg font-semibold">
        {legend}
        {required && <Star />}
      </legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <Choice
            key={o.value}
            on={value.includes(o.value)}
            onClick={() => onToggle(o.value)}
            className="min-h-11 gap-1.5 rounded-full px-3.5 font-medium"
          >
            {o.label}
            {value.includes(o.value) && <Check className="size-4.5" />}
          </Choice>
        ))}
      </div>
      <FieldProblemOf problem={problem} />
    </fieldset>
  );
}

export function TextInput({
  label,
  value,
  onChange,
  suffix,
  multiline,
  className,
  field,
  required,
  problem,
  ...rest
}: FieldState & {
  label: string;
  value: string;
  onChange: (value: string) => void;
  suffix?: string;
  multiline?: boolean;
  className?: string;
  id?: string;
  type?: "text" | "email" | "url" | "tel";
  inputMode?: "numeric";
  maxLength?: number;
  autoComplete?: string;
  dir?: "ltr";
}) {
  return (
    <label className="block scroll-mt-24" data-field={field}>
      <span className="mb-2 block text-lg font-semibold">
        {label}
        {required && <Star />}
      </span>
      {multiline ? (
        <textarea
          rows={3}
          value={value}
          aria-invalid={Boolean(problem)}
          onChange={(e) => onChange(e.target.value)}
          className={cn("field text-lg", problem && "border-destructive", className)}
        />
      ) : (
        <span className="relative block">
          <input
            autoComplete="off"
            {...rest}
            aria-required={required}
            aria-invalid={Boolean(problem)}
            value={value}
            onChange={(e) =>
              onChange(
                rest.inputMode === "numeric" ? e.target.value.replace(/\D/g, "") : e.target.value,
              )
            }
            className={cn(
              "field h-14 text-lg",
              suffix && "pe-14",
              problem && "border-destructive",
              className,
            )}
          />
          {suffix && (
            <span className="pointer-events-none absolute inset-y-0 end-4 flex items-center text-muted-foreground">
              {suffix}
            </span>
          )}
        </span>
      )}
      <FieldProblemOf problem={problem} />
    </label>
  );
}

/** Yes or no, said in one line. The whole line is the button. */
export function OnOff({
  label,
  about,
  on,
  busy = false,
  onChange,
}: {
  label: string;
  /** What it does, when the label alone does not say. */
  about?: string;
  on: boolean;
  busy?: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      disabled={busy}
      onClick={() => onChange(!on)}
      className="press flex min-h-16 w-full items-center gap-4 rounded-2xl border bg-card px-4 py-3 text-start text-lg font-semibold"
    >
      <span className="flex-1">
        {label}
        {about && (
          <span className="block text-base font-normal text-muted-foreground">{about}</span>
        )}
      </span>
      {busy && <Loader aria-hidden className="size-5 animate-spin" />}
      <span
        aria-hidden
        className={cn(
          "flex h-8 w-14 shrink-0 items-center rounded-full p-1 transition-colors",
          on ? "justify-end bg-primary text-primary" : "bg-muted-foreground/40",
        )}
      >
        <span className="grid size-6 place-items-center rounded-full bg-white">
          {on && <Check className="size-4" weight="bold" />}
        </span>
      </span>
    </button>
  );
}

/**
 * A switch that works the moment it is pressed, without a Save button. With `ask`, it first asks
 * "do you really want to do this?", saying what will happen.
 */
export function LiveSwitch({
  label,
  about,
  on,
  ask,
  onChange,
}: {
  label: string;
  about?: string;
  on: boolean;
  ask?: { on: DeskKey; off: DeskKey };
  onChange: (on: boolean) => Promise<unknown>;
}) {
  const { t } = useTranslation("desk");
  // Shown as asked for while it is being saved, and put back if that fails.
  const [going, setGoing] = useState<boolean | null>(null);

  async function change(next: boolean) {
    if (
      ask &&
      !(await confirmed({
        title: t("sure_title"),
        text: t(next ? ask.on : ask.off),
        yes: t(next ? "sure_on" : "sure_off"),
        no: t("sure_no"),
      }))
    )
      return;
    setGoing(next);
    try {
      await onChange(next);
      toast.success(t(next ? "now_on" : "now_off"));
    } catch {
      toast.error(t("error"));
    } finally {
      setGoing(null);
    }
  }

  return (
    <OnOff
      label={label}
      about={about}
      on={going ?? on}
      busy={going !== null}
      onChange={(next) => void change(next)}
    />
  );
}

/** The few ways to look at a list. */
export function Tabs<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
      {options.map((o) => (
        <Choice
          key={o.value}
          on={o.value === value}
          onClick={() => onChange(o.value)}
          className="shrink-0"
        >
          {o.label}
        </Choice>
      ))}
    </div>
  );
}

/** What a list shows while it loads, when it fails, and when there is nothing. */
export function ListState({
  query,
  empty,
  prop = "no-results",
}: {
  query: { isLoading: boolean; isError: boolean; refetch: () => unknown };
  empty: string;
  prop?: PropName;
}) {
  const { t } = useTranslation("desk");
  if (query.isLoading)
    return (
      <div className="grid min-h-40 place-items-center">
        <Loader className="size-7 animate-spin text-muted-foreground" />
      </div>
    );
  return (
    <div className="flex flex-col items-center py-4 text-center">
      <PropImage name={query.isError ? "error" : prop} className="size-44" />
      <p className="mt-2 text-h3">{query.isError ? t("load_error") : empty}</p>
      {query.isError && (
        <Button variant="outline" size="lg" className="mt-4" onClick={() => void query.refetch()}>
          {t("retry")}
        </Button>
      )}
    </div>
  );
}

export function Problem({ message }: { message: DeskKey | null }) {
  const { t } = useTranslation("desk");
  return (
    <p role="alert" className="font-semibold text-destructive empty:hidden">
      {message && t(message)}
    </p>
  );
}

const ROLE_KEYS: Record<string, DeskKey> = {
  Barber: "role_barber",
  Stylist: "role_stylist",
  Colourist: "role_colourist",
  "Nail technician": "role_nails",
  Beautician: "role_beautician",
  "Makeup artist": "role_makeup",
  Therapist: "role_therapist",
  Receptionist: "role_reception",
};

/** Job titles are stored in English; people see and choose them in their language. */
export function useRoles() {
  const { t } = useTranslation("desk");
  const label = (title: string) => (ROLE_KEYS[title] ? t(ROLE_KEYS[title]) : title);
  return {
    label,
    options: Object.keys(ROLE_KEYS).map((value) => ({ value, label: label(value) })),
  };
}

/** Switches between salons, for the few owners with more than one. */
export function SalonSelect({
  salons,
  value,
  onChange,
}: {
  salons: { id: string; name: string }[];
  value: string | null;
  onChange: (id: string) => void;
}) {
  const { t } = useTranslation("desk");
  if (salons.length < 2) return null;
  return (
    <SelectField
      label={t("salon")}
      hideLabel
      value={value ?? ""}
      onChange={onChange}
      options={salons.map((s) => ({ value: s.id, label: s.name }))}
      search={salons.length > 12}
      className="h-14 text-lg"
    />
  );
}

/** Delete, asked twice, without the browser's own pop-up. */
export function DeleteButton({
  asking,
  busy,
  onAsk,
  onDelete,
}: {
  asking: boolean;
  busy: boolean;
  onAsk: (asking: boolean) => void;
  onDelete: () => void;
}) {
  const { t } = useTranslation("desk");
  if (!asking)
    return (
      <Button
        type="button"
        variant="ghost"
        size="lg"
        className="w-full text-destructive"
        onClick={() => onAsk(true)}
      >
        {t("delete")}
      </Button>
    );
  return (
    <div className="space-y-2">
      <p className="text-center text-lg font-semibold">{t("delete_q")}</p>
      <div className="grid grid-cols-2 gap-2">
        <Button type="button" variant="outline" size="lg" onClick={() => onAsk(false)}>
          {t("back")}
        </Button>
        <Button type="button" variant="destructive" size="lg" disabled={busy} onClick={onDelete}>
          {t("yes_delete")}
        </Button>
      </div>
    </div>
  );
}
