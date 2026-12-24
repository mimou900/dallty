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

import { ServiceList } from "./profile-kit";
import { ANY_SPECIALIST } from "@/features/booking/any-specialist";
import { SpecialistStep } from "@/features/booking/components/specialist-step";
import type { BookingFlow } from "@/features/booking/use-booking-flow";

const service = {
  id: "1",
  name: "Balayage",
  description: null,
  category: "hair",
  duration_minutes: 30,
  price: 0,
  discount_price: null,
};

describe("ServiceList", () => {
  it("is a price list without Book or a made-up duration for a salon nobody can book", () => {
    const html = renderToStaticMarkup(h(ServiceList, { services: [service], currency: "DZD" }));
    expect(html).toContain("Balayage");
    expect(html).toContain("price_on_request");
    expect(html).not.toContain("min_2");
    expect(html).not.toContain("<button");
  });

  it("shows price, duration and Book for a salon on Dallty", () => {
    const html = renderToStaticMarkup(
      h(ServiceList, { services: [service], currency: "DZD", renderBook: () => "BOOK" }),
    );
    expect(html).toContain("BOOK");
    expect(html).toContain("min_2");
    expect(html).not.toContain("price_on_request");
  });
});

describe("SpecialistStep", () => {
  const flow = (people: string[]) =>
    ({
      service,
      serviceId: "1",
      staffId: ANY_SPECIALIST,
      business: { name: "Salon" },
      eligibleStaff: people.map((full_name, i) => ({ id: String(i), full_name })),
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
