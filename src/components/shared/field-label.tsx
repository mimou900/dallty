import type { ReactNode } from "react";

import { WarningCircle } from "@/components/icons";
import { useTranslation } from "@/lib/i18n/hooks";

/** The red star of every form: this one cannot be left empty. */
export function Star() {
  const { t } = useTranslation("marketplace");
  return (
    <>
      <span aria-hidden className="ms-1 text-destructive">
        *
      </span>
      <span className="sr-only"> ({t("required")})</span>
    </>
  );
}

/** What is wrong, right under the field it is about. */
export function FieldProblem({ children }: { children: ReactNode }) {
  if (!children) return null;
  return (
    <span role="alert" className="mt-2 flex items-start gap-1.5 font-semibold text-destructive">
      <WarningCircle aria-hidden className="mt-0.5 size-5 shrink-0" weight="fill" />
      <span>{children}</span>
    </span>
  );
}
