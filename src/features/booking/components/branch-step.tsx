import { ArrowLeft } from "@/components/icons";
import { useTranslation } from "@/lib/i18n/hooks";
import type { BookingFlow } from "@/features/booking/use-booking-flow";

export function BranchStep({ flow }: { flow: BookingFlow }) {
  const { t: tc } = useTranslation("client");
  const { business, branches, setSelectedBranchId } = flow;

  return (
    <section className="mt-7 animate-fade-up">
      <h2 className="text-h2">{tc("choose_a_location")}</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        {tc("has_locations_pick_the_one_that", {
          v1: business?.name ?? "",
          v2: branches.length,
        })}
      </p>
      <div className="mt-4 grid gap-3">
        {branches.map((b) => (
          <button
            key={b.id}
            type="button"
            onClick={() => setSelectedBranchId(b.id)}
            className="press flex items-center justify-between gap-4 rounded-3xl glass p-5 text-start transition-colors"
          >
            <span>
              <span className="block text-sm font-bold">
                {b.name}
                {b.is_main && (
                  <span className="ms-2 rounded-full bg-secondary px-2 py-0.5 text-[0.65rem] font-semibold text-secondary-foreground">
                    Main
                  </span>
                )}
              </span>
              {(b.city || b.address) && (
                <span className="mt-1 block text-xs text-muted-foreground">
                  {[b.address, b.city].filter(Boolean).join(", ")}
                </span>
              )}
            </span>
            <ArrowLeft className="size-4 rotate-180 text-muted-foreground rtl:rotate-0" />
          </button>
        ))}
      </div>
    </section>
  );
}
