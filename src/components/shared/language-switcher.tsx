import { Check, ChevronDown, Globe, Languages } from "@/components/icons";

import { LANGUAGES, useLocale, type Lang } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useTranslation } from "@/lib/i18n/hooks";

export const SHORT_LABEL: Record<Lang, string> = { en: "EN", fr: "FR", ar: "ع" };

/**
 * Language switcher (English / Français / العربية).
 * Writes the choice to the URL (?lang=) so each language is its own indexable page.
 */
export function LanguageSwitcher({
  className,
  variant = "segmented",
}: {
  className?: string;
  variant?: "segmented" | "row" | "icon" | "footer";
}) {
  const { t: tc } = useTranslation("client");
  const { lang, setLang } = useLocale();

  if (variant === "footer") {
    const current = LANGUAGES.find((l) => l.code === lang);
    return (
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={tc("language")}
          className={cn(
            "press flex min-h-11 items-center gap-2 rounded-2xl border border-current/25 px-3.5 text-sm font-semibold",
            className,
          )}
        >
          <Globe className="size-4 shrink-0" />
          {current?.native}
          <ChevronDown className="size-3.5 shrink-0" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-44 glass">
          {LANGUAGES.map((l) => (
            <DropdownMenuItem
              key={l.code}
              lang={l.code}
              onSelect={() => setLang(l.code)}
              className="flex items-center justify-between font-semibold"
            >
              {l.native}
              {lang === l.code && <Check className="size-4 shrink-0 text-foreground" />}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }

  if (variant === "icon") {
    return (
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={tc("language")}
          className={cn(
            "press flex h-11 shrink-0 items-center gap-1 rounded-full border bg-card px-3.5 text-sm font-semibold",
            className,
          )}
        >
          {SHORT_LABEL[lang]}
          <ChevronDown aria-hidden className="size-3.5" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-44 glass">
          {LANGUAGES.map((l) => (
            <DropdownMenuItem
              key={l.code}
              lang={l.code}
              onSelect={() => setLang(l.code)}
              className="flex items-center justify-between font-semibold"
            >
              {l.native}
              {lang === l.code && <Check className="size-4 shrink-0 text-foreground" />}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }

  if (variant === "row") {
    return (
      <div className={cn("flex items-center gap-2", className)}>
        {LANGUAGES.map((l) => (
          <button
            key={l.code}
            type="button"
            lang={l.code}
            aria-pressed={lang === l.code}
            onClick={() => setLang(l.code)}
            className={cn(
              "flex min-h-11 flex-1 items-center justify-center gap-2 rounded-2xl border px-3 text-sm font-semibold transition-colors",
              lang === l.code
                ? "border-primary bg-primary text-background"
                : "border-border bg-card text-foreground hover:bg-muted",
            )}
          >
            {lang === l.code && <Languages className="size-4 shrink-0" />}
            {l.native}
          </button>
        ))}
      </div>
    );
  }

  return (
    <div
      role="group"
      aria-label={tc("language")}
      className={cn(
        "flex items-center gap-0.5 rounded-2xl border border-border bg-card p-0.5",
        className,
      )}
    >
      {LANGUAGES.map((l) => (
        <button
          key={l.code}
          type="button"
          lang={l.code}
          aria-pressed={lang === l.code}
          onClick={() => setLang(l.code)}
          className={cn(
            "min-h-9 rounded-[0.9rem] px-2.5 text-xs font-bold transition-colors",
            lang === l.code
              ? "bg-primary text-primary-foreground"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          {SHORT_LABEL[l.code]}
        </button>
      ))}
    </div>
  );
}
