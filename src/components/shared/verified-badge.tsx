import { useTranslation } from "@/lib/i18n/hooks";
import { cn } from "@/lib/utils";

/** The blue badge with a white check that every social network uses. Always this
 *  one, never a brand colour: people recognise it without reading. */
export function VerifiedBadge({ className }: { className?: string }) {
  const { t: tc } = useTranslation("client");
  return (
    <svg
      viewBox="0 0 24 24"
      role="img"
      aria-label={tc("verified_by_dallty")}
      className={cn("inline size-4.5 shrink-0", className)}
    >
      <path
        fill="#0095f6"
        d="M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76Z"
      />
      <path
        d="m8.4 12.3 2.4 2.4 4.8-5"
        fill="none"
        stroke="#fff"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
