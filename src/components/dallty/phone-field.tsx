import { useState } from "react";
import { Phone } from "lucide-react";

import { useCountries, getCountryByCode, getDefaultCountry } from "@/lib/reference-data";
import { digitsOnly, isValidNational } from "@/lib/phone";
import { telHref } from "@/lib/phone";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/dallty/select";
import { useTranslation } from "@/lib/i18n/hooks";
import { cn } from "@/lib/utils";

export type PhoneFieldValue = { countryCode: string; national: string };

/** Country dial-code select + national number. Stores as E.164 (`+213541678551`). */
export function PhoneField({
  value,
  onChange,
  label = "Phone number",
  required,
  id = "phone",
  hint,
  dir,
  disabled,
  large,
}: {
  value: PhoneFieldValue;
  onChange: (next: PhoneFieldValue) => void;
  label?: string;
  required?: boolean;
  id?: string;
  hint?: string;
  dir?: "ltr" | "rtl";
  disabled?: boolean;
  /** Sign-in: bigger digits and keys. */
  large?: boolean;
}) {
  const { t: tc } = useTranslation("client");
  const countries = useCountries();
  const country = getCountryByCode(value.countryCode) ?? getDefaultCountry();
  // Only once they have left the field: nobody likes an error while still typing.
  const [left, setLeft] = useState(false);
  const invalid =
    left && value.national.length > 0 && !isValidNational(country.calling_code, value.national);

  return (
    <div>
      <label htmlFor={id} className={cn("mb-1.5 block font-semibold", !large && "text-sm")}>
        {label}
        {required ? <span className="text-destructive"> *</span> : null}
      </label>
      <div className="flex gap-2" dir="ltr">
        <Select
          value={country.iso_code}
          onValueChange={(v) => onChange({ ...value, countryCode: v })}
          disabled={disabled}
        >
          <SelectTrigger
            aria-label={tc("country_code")}
            className={cn(
              "w-auto shrink-0 whitespace-nowrap px-3 font-semibold",
              large && "h-14 text-lg",
            )}
          >
            <SelectValue>
              {country.flag} {country.calling_code}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {(countries.data ?? [country]).map((c) => (
              <SelectItem key={c.iso_code} value={c.iso_code}>
                {c.flag} {c.calling_code}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <input
          id={id}
          type="tel"
          inputMode="tel"
          required={required}
          autoComplete="tel-national"
          placeholder="0541 678 551"
          value={value.national}
          onChange={(e) =>
            onChange({ ...value, national: digitsOnly(e.target.value).slice(0, 15) })
          }
          onFocus={() => setLeft(false)}
          onBlur={() => setLeft(true)}
          aria-invalid={invalid}
          disabled={disabled}
          className={cn("field", large && "h-14 text-xl font-semibold tracking-wide")}
        />
      </div>
      <p
        className={cn(
          "mt-1.5",
          !large && "text-xs",
          invalid ? "text-destructive" : "text-muted-foreground",
        )}
        dir={dir}
      >
        {invalid ? tc("enter_a_valid_number_for_the") : (hint ?? tc("we_only_use_this_to_confirm"))}
      </p>
    </div>
  );
}

/** Small click-to-call button used across staff / owner / admin appointment lists. */
export function CallButton({
  phone,
  name,
  className = "",
}: {
  phone?: string | null;
  name?: string | null;
  className?: string;
}) {
  const { t: tc } = useTranslation("client");
  const href = telHref(phone);
  if (!href) return null;
  return (
    <a
      href={href}
      onClick={(e) => e.stopPropagation()}
      aria-label={name ? tc("call_2", { v1: name }) : tc("call_client")}
      className={`press inline-flex min-h-11 items-center gap-1.5 rounded-2xl bg-primary px-3 text-xs font-bold text-primary-foreground ${className}`}
    >
      <Phone className="size-3.5" /> {tc("call")}
    </a>
  );
}
