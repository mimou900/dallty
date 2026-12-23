import { useTranslation } from "@/lib/i18n/hooks";
import { useBookingStatusLabel } from "@/features/booking/components/booking-status";
import { type StatusFilter } from "@/features/booking/my-booking";

/** Horizontally-scrollable status nav (brief §1/§2/§16/§26) — replaces the old
 *  role pill. Never shrinks its own text to fit; on narrow phones it scrolls
 *  instead (same pattern as the search page's date-nav row). */
export function StatusTabs({
  active,
  onChange,
  isManager,
}: {
  isManager: boolean;
  active: StatusFilter;
  onChange: (next: StatusFilter) => void;
}) {
  const { t } = useTranslation("booking");
  const label = useBookingStatusLabel(isManager);
  const tabs: { key: StatusFilter; label: string }[] = [
    { key: "all", label: t("customer.filter_all") },
    { key: "confirmed", label: label("confirmed") },
    { key: "pending", label: label("pending") },
    { key: "cancelled", label: label("cancelled") },
    { key: "completed", label: label("completed") },
  ];
  return (
    <div
      role="tablist"
      aria-label={t("customer.page_title")}
      className="scrollbar-hide -mx-4 flex gap-2 overflow-x-auto px-4 pb-1"
    >
      {tabs.map((tab) => {
        const isActive = active === tab.key;
        return (
          <button
            key={tab.key}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(tab.key)}
            className={`press shrink-0 whitespace-nowrap rounded-full min-h-11 px-4 text-sm font-bold transition-colors ${
              isActive
                ? "bg-primary text-primary-foreground"
                : "bg-secondary text-muted-foreground hover:bg-secondary/80"
            }`}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}
