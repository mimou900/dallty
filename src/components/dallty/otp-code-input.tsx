import { forwardRef } from "react";

import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { cn } from "@/lib/utils";

/** Arabic keyboards can type ٠-٩ or ۰-۹; the code is always checked as 0-9. */
function toDigits(text: string) {
  return text
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/\D/g, "");
}

/** Six-digit code entry, one box per digit. Shared by every place a code is typed. */
export const OtpCodeInput = forwardRef<
  HTMLInputElement,
  {
    value: string;
    onChange: (value: string) => void;
    disabled?: boolean;
    label?: string;
    describedBy?: string;
    invalid?: boolean;
  }
>(({ value, onChange, disabled, label, describedBy, invalid }, ref) => (
  // A code reads left to right in Arabic too.
  <div dir="ltr">
    <InputOTP
      ref={ref}
      maxLength={6}
      value={value}
      onChange={(next) => onChange(toDigits(next))}
      pasteTransformer={toDigits}
      disabled={disabled}
      inputMode="numeric"
      autoComplete="one-time-code"
      aria-label={label}
      aria-describedby={describedBy}
      aria-invalid={invalid}
      containerClassName="w-full"
    >
      <InputOTPGroup className="mx-auto grid w-full max-w-sm grid-cols-6 gap-2">
        {[0, 1, 2, 3, 4, 5].map((index) => (
          <InputOTPSlot
            key={index}
            index={index}
            className={cn(
              "h-16 w-full rounded-2xl border-2 border-input bg-card text-2xl font-semibold shadow-none first:rounded-l-2xl first:border-l-2 last:rounded-r-2xl",
              value.length > index && "border-primary",
              invalid && "border-destructive",
            )}
          />
        ))}
      </InputOTPGroup>
    </InputOTP>
  </div>
));
OtpCodeInput.displayName = "OtpCodeInput";
