import { useState } from "react";
import { Phone } from "@/components/icons";

import { useCountries, getCountryByCode, getDefaultCountry, translate } from "@/lib/reference-data";
import { digitsOnly, isValidNational } from "@/lib/phone";
import { telHref } from "@/lib/phone";
import { SelectField } from "@/components/dallty/select-field";
import { useLocale } from "@/lib/i18n";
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
  const { lang } = useLocale();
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
        <SelectField
          hideLabel
          label={tc("country_code")}
          value={country.iso_code}
          onChange={(v) => onChange({ ...value, countryCode: v })}
          options={(countries.data ?? [country]).map((c) => ({
            value: c.iso_code,
            label: `${c.flag} ${translate(c, lang)} ${c.calling_code}`,
            short: `${c.flag} ${c.calling_code}`,
          }))}
          search
          disabled={disabled}
          className={cn("w-auto gap-1.5 px-3 font-semibold", large && "h-14 text-lg")}
          wrapperClassName="shrink-0"
        />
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
