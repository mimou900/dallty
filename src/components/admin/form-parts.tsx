import type { ReactNode } from "react";
import { Check, ChevronDown, Loader } from "@/components/icons";

import { PropImage, type PropName } from "@/components/dallty/prop-image";
import { Button } from "@/components/ui/button";
import { useTranslation } from "@/lib/i18n/hooks";
import type { NamespaceKeyMap } from "@/lib/i18n/keys.gen";
import { cn } from "@/lib/utils";
import { SelectField } from "@/components/dallty/select-field";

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

/** A question with several possible answers. */
export function Choices<T extends string>({
  legend,
  options,
  value,
  onToggle,
}: {
  legend: string;
  options: { value: T; label: string }[];
  value: readonly T[];
  onToggle: (value: T) => void;
}) {
  return (
    <fieldset>
      <legend className="mb-2 text-lg font-semibold">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <Choice key={o.value} on={value.includes(o.value)} onClick={() => onToggle(o.value)}>
            {o.label}
            {value.includes(o.value) && <Check className="size-5" />}
          </Choice>
        ))}
      </div>
    </fieldset>
  );
}

export function TextInput({
  label,
  value,
  onChange,
  suffix,
  multiline,
  ...rest
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  suffix?: string;
  multiline?: boolean;
  id?: string;
  type?: "text" | "email" | "url" | "tel";
  inputMode?: "numeric";
  maxLength?: number;
  autoComplete?: string;
  dir?: "ltr";
}) {
  return (
    <label className="block">
      <span className="mb-2 block text-lg font-semibold">{label}</span>
      {multiline ? (
        <textarea
          rows={3}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="field text-lg"
        />
      ) : (
        <span className="relative block">
          <input
            autoComplete="off"
            {...rest}
            value={value}
            onChange={(e) =>
              onChange(
                rest.inputMode === "numeric" ? e.target.value.replace(/\D/g, "") : e.target.value,
              )
            }
            className={cn("field h-14 text-lg", suffix && "pe-16")}
          />
          {suffix && (
            <span className="pointer-events-none absolute inset-y-0 end-4 flex items-center text-muted-foreground">
              {suffix}
            </span>
          )}
        </span>
      )}
    </label>
  );
}

/** Yes or no, said in one line. The whole line is the button. */
export function OnOff({
  label,
  on,
  onChange,
}: {
  label: string;
  on: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => onChange(!on)}
      className="press flex min-h-16 w-full items-center gap-4 rounded-2xl border bg-card px-4 py-3 text-start text-lg font-semibold"
    >
      <span className="flex-1">{label}</span>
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

/** Everything most people never need, out of the way. */
export function More({ children }: { children: ReactNode }) {
  const { t } = useTranslation("desk");
  return (
    <details className="group">
      <summary className="press flex min-h-13 cursor-pointer list-none items-center justify-between rounded-2xl bg-secondary px-4 text-lg font-semibold [&::-webkit-details-marker]:hidden">
        {t("more")}
        <ChevronDown className="size-5 transition-transform group-open:rotate-180" />
      </summary>
      <div className="space-y-5 pt-5">{children}</div>
    </details>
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
