import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/i18n/hooks", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ lang: "en" }) }));
vi.mock("@/hooks/use-date-format", () => ({ useDateFormat: () => () => "date" }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/features/business/catalog-labels", () => ({
  useCatalogLabels: () => ({ serviceCategory: (c: string) => c }),
}));

import { ServiceList, type ProfileService } from "./profile-kit";
import { ANY_SPECIALIST } from "@/features/booking/any-specialist";
import { SpecialistStep } from "@/features/booking/components/specialist-step";
import type { BookingFlow } from "@/features/booking/use-booking-flow";

const service: ProfileService = {
  id: "1",
  name: "Balayage",
  description: null,
  category: "hair",
  duration_minutes: 30,
  price: 0,
  discount_price: null,
};

describe("ServiceList", () => {
  const render = (services: ProfileService[], published = false) =>
    renderToStaticMarkup(
      h(ServiceList, { services, currency: "DZD", published, renderBook: () => "BOOK" }),
    );

  it("can be booked at a salon that has not joined, without a made-up duration", () => {
    const html = render([service], true);
    expect(html).toContain("BOOK");
    expect(html).toContain("price_on_request");
    expect(html).not.toContain("min_2");
  });

  it("shows price, duration and Book for a salon on Dallty", () => {
    const html = render([{ ...service, price: 1500 }]);
    expect(html).toContain("BOOK");
    expect(html).toContain("min_2");
    expect(html).not.toContain("price_on_request");
  });

  it("names the types only when there are several, the biggest first", () => {
    expect(render([service])).not.toContain("<h3");
    const html = render([
      { ...service, id: "2", category: "makeup" },
      { ...service, id: "3", category: "barber" },
      { ...service, id: "4", category: "barber", price: 900 },
    ]);
    expect(html.match(/<h3/g)).toHaveLength(2);
    expect(html.indexOf(">barber<")).toBeLessThan(html.indexOf(">makeup<"));
  });
});

describe("SpecialistStep", () => {
  const flow = (people: string[]) =>
    ({
      service,
      serviceId: "1",
      staffId: ANY_SPECIALIST,
      business: { name: "Salon" },
      eligibleStaff: people.map((full_name, i) => ({ id: String(i), full_name, own_prices: {} })),
      pairInfo: () => ({ open_slots: 3, has_schedule: true }),
      availabilityQuery: { isLoading: false },
      staffRatings: new Map(),
      nextAvailableByStaff: new Map(),
      setStep: () => {},
      selectStaff: () => {},
    }) as unknown as BookingFlow;

  it("starts on any professional and still offers each person", () => {
    const html = renderToStaticMarkup(h(SpecialistStep, { flow: flow(["Sara", "Lina"]) }));
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(1);
    expect(html.indexOf('aria-pressed="true"')).toBeLessThan(html.indexOf("any_professional"));
    expect(html).toContain("Sara");
    expect(html).toContain("Lina");
  });
});
