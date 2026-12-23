import { useMemo } from "react";
import { Check, X } from "@/components/icons";

import {
  checkPassword,
  isPasswordValid,
  passwordStrength,
  type PasswordPolicyId,
} from "@/features/auth/password-policy";
import { useTranslation } from "@/lib/i18n/hooks";
import type { NamespaceKeyMap } from "@/lib/i18n/keys.gen";

export function isPasswordStrong(value: string, policy: PasswordPolicyId = "privileged") {
  return isPasswordValid(value, policy);
}

/**
 * Live password checklist + strength bar. The rules shown depend on the
 * account policy: simple for customers, full complexity for business roles.
 * Sources its own translation from the active app language — previously
 * took a `lang` prop that its two real callers never passed, so it always
 * rendered English regardless of the active language.
 */
export function PasswordStrength({
  value,
  policy = "privileged",
  className = "",
}: {
  value: string;
  policy?: PasswordPolicyId;
  className?: string;
}) {
  const { t } = useTranslation("auth");
  const checks = useMemo(() => checkPassword(value, policy), [value, policy]);
  const total = checks.length;
  const score = checks.filter((c) => c.ok).length;

  if (!value) return null;

  const level = passwordStrength(value, policy);
  const levelLabel = t(`password_strength.${level}` as NamespaceKeyMap["auth"]);
  const barColor =
    level === "weak" ? "bg-destructive" : level === "good" ? "bg-amber-500" : "bg-emerald-500";
  const textColor =
    level === "weak"
      ? "text-destructive"
      : level === "good"
        ? "text-amber-500"
        : "text-emerald-500";
  const width = level === "strong" ? 100 : Math.max(12, (score / total) * 100);

  return (
    <div className={`rounded-2xl glass-soft p-3.5 ${className}`}>
      <div className="flex items-center justify-between gap-3">
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
          <div
            className={`h-full rounded-full transition-all duration-300 ${barColor}`}
            style={{ width: `${width}%` }}
          />
        </div>
        <span className={`shrink-0 text-xs font-bold ${textColor}`}>{levelLabel}</span>
      </div>
      <ul className="mt-3 grid grid-cols-1 gap-1.5 text-xs sm:grid-cols-2">
        {checks.map((c) => (
          <li
            key={c.rule.id}
            className={`flex items-center gap-2 font-semibold ${
              c.ok ? "text-emerald-500" : "text-muted-foreground"
            }`}
          >
            {c.ok ? (
              <Check className="size-3.5 shrink-0" />
            ) : (
              <X className="size-3.5 shrink-0 opacity-60" />
            )}
            {t(`password_rule.${c.rule.id}` as NamespaceKeyMap["auth"])}
          </li>
        ))}
      </ul>
    </div>
  );
}
