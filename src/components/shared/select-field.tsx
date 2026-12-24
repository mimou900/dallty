import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";

import { Check, ChevronDown, Search, X } from "@/components/icons";
import { Star } from "@/components/shared/field-label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useBreakpoint } from "@/hooks/use-breakpoint";
import { useTranslation } from "@/lib/i18n/hooks";
import { cn } from "@/lib/utils";

export type SelectOption = {
  value: string;
  label: string;
  /** Shorter text for the closed field, when the label is long. */
  short?: string;
  /** Written at the end of the line: a price, a length. */
  hint?: string;
};

const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/**
 * The one way to choose from a list. On phones the list slides up from the bottom, near the
 * thumb; on a computer it opens under the field. It opens on the chosen line. Works with the
 * keyboard: arrows, Home, End, the first letters, Enter, Escape.
 *
 * Four choices or fewer: show them all as chips instead, nobody should open a list for that.
 */
export function SelectField({
  label,
  hideLabel,
  required = false,
  value,
  onChange,
  options,
  placeholder,
  search,
  allowOther,
  numeric,
  disabled,
  dir,
  className,
  wrapperClassName,
}: {
  label: string;
  /** When the words around the field already say what it is. */
  hideLabel?: boolean;
  required?: boolean;
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
  /** For long lists: cities, countries, years. */
  search?: boolean;
  /** They may keep what they typed when the list does not have it. */
  allowOther?: boolean;
  /** The search is a number: opens the number keyboard. */
  numeric?: boolean;
  disabled?: boolean;
  dir?: "ltr" | "rtl";
  className?: string;
  wrapperClassName?: string;
}) {
  const { t } = useTranslation("client");
  const [open, setOpen] = useState(false);
  const desktop = useBreakpoint() === "desktop";
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const chosen = options.find((o) => o.value === value);
  const shown = chosen?.short ?? chosen?.label ?? (allowOther && value ? value : undefined);

  function choose(next: string) {
    setOpen(false);
    if (next !== value) onChange(next);
  }

  const field = (
    <button
      ref={trigger}
      type="button"
      role="combobox"
      aria-haspopup="listbox"
      aria-expanded={open}
      aria-controls={open ? `${id}-list` : undefined}
      aria-label={shown ? `${label}: ${shown}` : label}
      disabled={disabled}
      onClick={() => setOpen(!open)}
      onKeyDown={(e) => {
        if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
        e.preventDefault();
        setOpen(true);
      }}
      className={cn(
        "field flex cursor-pointer items-center justify-between gap-2 text-start",
        className,
      )}
    >
      <span dir={dir} className={cn("truncate", !shown && "text-muted-foreground")}>
        {shown ?? placeholder ?? t("choose")}
      </span>
      <ChevronDown
        className={cn(
          "size-5 shrink-0 text-muted-foreground transition-transform",
          open && "rotate-180",
        )}
      />
    </button>
  );

  const list = (
    <OptionList
      id={`${id}-list`}
      label={label}
      options={options}
      value={value}
      search={search}
      allowOther={allowOther}
      numeric={numeric}
      dir={dir}
      onChoose={choose}
    />
  );

  return (
    <div className={cn("min-w-0", wrapperClassName)}>
      {!hideLabel && (
        <span aria-hidden className="mb-1.5 block font-semibold">
          {label}
          {required && <Star />}
        </span>
      )}
      {desktop ? (
        <Popover open={open} onOpenChange={setOpen} modal>
          <PopoverTrigger asChild>{field}</PopoverTrigger>
          <PopoverContent
            align="start"
            sideOffset={6}
            onOpenAutoFocus={(e) => e.preventDefault()}
            className="flex max-h-[min(22rem,var(--radix-popover-content-available-height))] w-(--radix-popover-trigger-width) min-w-52 flex-col overflow-hidden rounded-2xl p-0"
          >
            {list}
          </PopoverContent>
        </Popover>
      ) : (
        <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
          {field}
          <DialogPrimitive.Portal>
            <DialogPrimitive.Overlay className="fixed inset-0 z-(--z-drawer) bg-black/50 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
            <DialogPrimitive.Content
              aria-describedby={undefined}
              onOpenAutoFocus={(e) => e.preventDefault()}
              onCloseAutoFocus={(e) => {
                e.preventDefault();
                trigger.current?.focus({ preventScroll: true });
              }}
              className={cn(
                "fixed inset-x-0 bottom-0 z-(--z-drawer) mx-auto flex max-h-[75dvh] w-full max-w-xl flex-col rounded-t-4xl bg-card pb-[env(safe-area-inset-bottom)] text-card-foreground shadow-elevation-high outline-none duration-200 data-[state=closed]:animate-out data-[state=closed]:slide-out-to-bottom data-[state=open]:animate-in data-[state=open]:slide-in-from-bottom",
                search && "h-[75dvh]",
              )}
            >
              <header className="flex shrink-0 items-center gap-2 py-2 ps-5 pe-2">
                <DialogPrimitive.Title className="min-w-0 flex-1 truncate text-h3">
                  {label}
                </DialogPrimitive.Title>
                <DialogPrimitive.Close
                  aria-label={t("close")}
                  className="grid size-11 shrink-0 place-items-center rounded-full hover:bg-secondary"
                >
                  <X className="size-5" />
                </DialogPrimitive.Close>
              </header>
              {list}
            </DialogPrimitive.Content>
          </DialogPrimitive.Portal>
        </DialogPrimitive.Root>
      )}
    </div>
  );
}

function OptionList({
  id,
  label,
  options,
  value,
  search,
  allowOther,
  numeric,
  dir,
  onChoose,
}: {
  id: string;
  label: string;
  options: SelectOption[];
  value: string;
  search?: boolean;
  allowOther?: boolean;
  numeric?: boolean;
  dir?: "ltr" | "rtl";
  onChoose: (value: string) => void;
}) {
  const { t } = useTranslation("client");
  const desktop = useBreakpoint() === "desktop";
  const [term, setTerm] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const typed = useRef({ text: "", at: 0 });

  const found = useMemo(() => {
    const own = term.trim();
    const q = plain(own);
    if (!q) return options;
    const hits = options.filter((o) => plain(o.label).includes(q));
    return allowOther && !hits.some((o) => plain(o.label) === q)
      ? [...hits, { value: own, label: own }]
      : hits;
  }, [options, term, allowOther]);

  const rows = () => [...(box.current?.querySelectorAll<HTMLElement>("[role=option]") ?? [])];

  useEffect(() => {
    // One frame later: the floating list has no size before it is placed.
    const frame = requestAnimationFrame(() => {
      const list = box.current;
      const row = list?.querySelector<HTMLElement>("[aria-selected=true]");
      if (list && row)
        list.scrollTop +=
          row.getBoundingClientRect().top -
          list.getBoundingClientRect().top -
          (list.clientHeight - row.offsetHeight) / 2;
      // On a phone the keyboard would cover half the list: it opens only when asked for.
      if (search && desktop) input.current?.focus({ preventScroll: true });
      else (row ?? rows()[0])?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
    // Only when the list opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function onKeyDown(e: KeyboardEvent) {
    const all = rows();
    if (!all.length) return;
    const at = all.indexOf(document.activeElement as HTMLElement);
    const inSearch = document.activeElement === input.current;
    const to =
      e.key === "ArrowDown"
        ? Math.min(at + 1, all.length - 1)
        : e.key === "ArrowUp"
          ? at - 1
          : e.key === "Home" && !inSearch
            ? 0
            : e.key === "End" && !inSearch
              ? all.length - 1
              : null;
    if (to !== null) {
      e.preventDefault();
      (to < 0 ? (input.current ?? all[0]) : all[to]).focus();
      return;
    }
    if (e.key === "Enter" && inSearch) {
      e.preventDefault();
      if (term) all[0].click();
      return;
    }
    if (inSearch || e.key.length !== 1 || e.key === " " || e.ctrlKey || e.metaKey) return;
    if (search) {
      input.current?.focus();
      return;
    }
    const now = Date.now();
    const text = (now - typed.current.at < 700 ? typed.current.text : "") + plain(e.key);
    typed.current = { text, at: now };
    all.find((row) => plain(row.textContent ?? "").startsWith(text))?.focus();
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col" onKeyDown={onKeyDown}>
      {search && (
        <label className="mx-3 mb-2 flex min-h-12 shrink-0 items-center gap-2 rounded-2xl bg-secondary px-3 focus-within:ring-2 focus-within:ring-primary lg:mt-3">
          <Search className="size-5 shrink-0 text-muted-foreground" />
          <input
            ref={input}
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            inputMode={numeric ? "numeric" : undefined}
            enterKeyHint="done"
            autoComplete="off"
            placeholder={t("find")}
            aria-label={`${t("find")}: ${label}`}
            aria-controls={id}
            className="h-12 min-w-0 flex-1 bg-transparent text-base outline-none"
          />
        </label>
      )}
      <div
        ref={box}
        id={id}
        role="listbox"
        aria-label={label}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-2 lg:pt-2"
      >
        {found.map((o) => {
          const on = o.value === value;
          return (
            <button
              key={o.value}
              type="button"
              role="option"
              aria-selected={on}
              tabIndex={-1}
              onClick={() => onChoose(o.value)}
              className={cn(
                "flex min-h-13 w-full items-center gap-3 rounded-xl px-3 py-2 text-start text-lg outline-none hover:bg-secondary focus-visible:bg-secondary lg:min-h-11 lg:text-base",
                on && "bg-primary-surface font-semibold",
              )}
            >
              <span dir={dir} className="min-w-0 flex-1 text-start">
                {o.label}
              </span>
              {o.hint && (
                <span className="shrink-0 text-base font-normal text-muted-foreground">
                  {o.hint}
                </span>
              )}
              {on && <Check weight="bold" className="size-5 shrink-0 text-primary" />}
            </button>
          );
        })}
        {found.length === 0 && (
          <p role="status" className="px-3 py-6 text-center text-muted-foreground">
            {t("nothing_found")}
          </p>
        )}
      </div>
    </div>
  );
}

/** Times and other plain values: the value is the label. */
export const asOptions = (values: string[]): SelectOption[] =>
  values.map((value) => ({ value, label: value }));
