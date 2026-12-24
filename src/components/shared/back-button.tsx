import { Link, type LinkProps } from "@tanstack/react-router";

import { ArrowLeft } from "@/components/icons";
import { useTranslation } from "@/lib/i18n/hooks";
import { cn } from "@/lib/utils";

/** The way back, always the same: an arrow and the word, on a grey pill. It points right in Arabic. */
export function BackButton({ className, ...to }: Pick<LinkProps, "to"> & { className?: string }) {
  const { t } = useTranslation("marketplace");
  return (
    <Link
      {...to}
      className={cn(
        "press inline-flex min-h-12 items-center gap-1.5 rounded-full bg-secondary pe-4 ps-3 font-semibold",
        className,
      )}
    >
      <ArrowLeft className="size-5 rtl:rotate-180" weight="bold" />
      {t("back_word")}
    </Link>
  );
}
