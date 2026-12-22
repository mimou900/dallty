import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/countries";
import { useTranslation } from "@/lib/i18n/hooks";

type ServiceRow = {
  id: string;
  name: string;
  description: string | null;
  category: string;
  duration_minutes: number;
  price: number | string;
  discount_price: number | string | null;
};

/** Services & prices, grouped by category (brief §12-13). Extracted from the old
 *  BusinessOverview monolith unchanged in substance — same grouping, same per-service
 *  Book button wired straight into the existing booking flow (brief §14/§48: never a new
 *  booking system, always the existing service -> specialist -> date/time -> confirm one). */
export function BusinessServices({
  services,
  priceRange,
  currency,
  onBook,
}: {
  services: ServiceRow[];
  priceRange: string;
  currency: string;
  onBook: (serviceId: string) => void;
}) {
  const { t: tc } = useTranslation("client");
  const byCategory = services.reduce<Record<string, ServiceRow[]>>((acc, s) => {
    (acc[s.category] ??= []).push(s);
    return acc;
  }, {});

  return (
    <section id="services" className="scroll-mt-32">
      <div className="flex items-end justify-between gap-3">
        <h2 className="text-h3">{tc("services_prices")}</h2>
        {priceRange ? <span className="text-sm text-muted-foreground">{priceRange}</span> : null}
      </div>

      {services.length === 0 ? (
        <p className="mt-4 rounded-2xl border border-border p-6 text-center text-sm text-muted-foreground">
          {tc("this_shop_hasnt_published_its_service")}
        </p>
      ) : (
        <div className="mt-4 space-y-5">
          {Object.entries(byCategory).map(([category, list]) => (
            <div key={category}>
              <h3 className="font-sans font-semibold text-muted-foreground">{category}</h3>
              <ul className="divide-y border-b">
                {list.map((s) => {
                  const price = Number(s.discount_price ?? s.price);
                  return (
                    <li key={s.id} className="flex items-center justify-between gap-4 py-4">
                      <div className="min-w-0">
                        <p className="font-semibold">{s.name}</p>
                        <p className="mt-0.5 line-clamp-2 text-sm text-muted-foreground">
                          {tc("min", {
                            v1: s.duration_minutes,
                            v2: s.description ? ` · ${s.description}` : "",
                          })}
                        </p>
                        <p className="mt-1.5">
                          {formatMoney(price, currency)}
                          {s.discount_price != null && (
                            <s className="ms-2 text-sm text-muted-foreground">
                              {formatMoney(Number(s.price), currency)}
                            </s>
                          )}
                        </p>
                      </div>
                      <Button variant="outline" onClick={() => onBook(s.id)}>
                        {tc("book")}
                      </Button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
