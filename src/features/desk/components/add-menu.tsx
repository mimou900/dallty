import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";

import { CalendarPlus, Plus, Scissors, UserCog } from "@/components/icons";
import { ListSkeleton } from "@/components/shared/skeletons";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { FullPage } from "@/components/ui/full-page";
import { useAddBooking } from "@/features/desk/components/add-booking";
import { SalonSelect } from "@/features/desk/components/form-parts";
import { newPerson, PersonForm } from "@/features/desk/components/person-form";
import { newService, ServiceForm } from "@/features/desk/components/service-form";
import { useActiveBusiness, useActiveCurrency } from "@/features/desk/queries/businesses";
import { useManagedServices } from "@/features/desk/queries/services";
import { useManagedStaff } from "@/features/desk/queries/staff";
import { serviceTypes } from "@/features/desk/service-names";
import { useTranslation } from "@/lib/i18n/hooks";
import { cn } from "@/lib/utils";

type What = "appointment" | "service" | "person";

const CHOICES = [
  {
    what: "appointment",
    icon: CalendarPlus,
    label: "add_appointment",
    about: "add_appointment_about",
    tile: "bg-lime text-lime-foreground",
  },
  {
    what: "service",
    icon: Scissors,
    label: "svc_add",
    about: "add_service_about",
    tile: "bg-primary text-primary-foreground",
  },
  {
    what: "person",
    icon: UserCog,
    label: "team_add",
    about: "add_person_about",
    tile: "bg-wait text-wait-foreground",
  },
] as const;

/**
 * The plus button. It asks what to add: an owner has an appointment, a service or someone in the
 * team; a professional has the first two; someone who only answers the phone goes straight to
 * the appointment.
 */
export function AddMenu({
  who,
  round,
}: {
  who: "owner" | "professional" | "desk";
  /** In the bar at the bottom of a phone. */
  round?: boolean;
}) {
  const { t } = useTranslation("desk");
  const addBooking = useAddBooking();
  const [adding, setAdding] = useState<What | null>(null);
  const choices = CHOICES.filter((c) => who === "owner" || c.what !== "person");
  const start = (what: What) => (what === "appointment" ? addBooking() : setAdding(what));

  const button = (props: { onClick?: () => void }) =>
    round ? (
      <button
        type="button"
        className="group flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs font-bold"
        {...props}
      >
        <span className="grid size-10 place-items-center rounded-full bg-lime text-lime-foreground transition-transform group-data-[state=open]:rotate-45">
          <Plus aria-hidden className="size-6" weight="bold" />
        </span>
        {t("add_short")}
      </button>
    ) : (
      <Button variant="lime" size="lg" {...props}>
        <Plus /> {t(who === "desk" ? "add" : "add_short")}
      </Button>
    );

  if (who === "desk") return button({ onClick: () => addBooking() });

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>{button({})}</DropdownMenuTrigger>
        <DropdownMenuContent
          side={round ? "top" : "bottom"}
          align={round ? "center" : "start"}
          sideOffset={12}
          collisionPadding={12}
          className="w-[min(22rem,calc(100vw-1.5rem))] rounded-3xl p-2 shadow-elevation-high"
        >
          <DropdownMenuLabel className="px-3 pb-2 pt-2 text-h3">{t("add_what")}</DropdownMenuLabel>
          {choices.map((c) => (
            <DropdownMenuItem
              key={c.what}
              onSelect={() => start(c.what)}
              className="press min-h-18 cursor-pointer gap-3 rounded-2xl p-2.5 focus:bg-secondary"
            >
              <span className={cn("grid size-13 shrink-0 place-items-center rounded-2xl", c.tile)}>
                <c.icon aria-hidden className="size-7" />
              </span>
              <span className="min-w-0">
                <span className="block text-lg font-semibold leading-snug">{t(c.label)}</span>
                <span className="block text-base leading-snug text-muted-foreground">
                  {t(c.about)}
                </span>
              </span>
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <FullPage
        open={adding !== null}
        onOpenChange={(open) => !open && setAdding(null)}
        title={t(adding === "person" ? "team_add" : "svc_add")}
      >
        {adding && (
          <AddThing
            person={adding === "person"}
            own={who === "professional"}
            onDone={() => setAdding(null)}
          />
        )}
      </FullPage>
    </>
  );
}

function AddThing({ person, own, onDone }: { person: boolean; own: boolean; onDone: () => void }) {
  const { t } = useTranslation("desk");
  const { businesses, isLoading } = useActiveBusiness();
  const [chosen, setChosen] = useState<string | null>(null);
  const salon = businesses.find((b) => b.id === chosen) ?? businesses[0];

  if (isLoading) return <ListSkeleton />;
  if (!salon) return <p className="py-8 text-center text-lg">{t("load_error")}</p>;
  return (
    <div className="flex flex-1 flex-col gap-6">
      <SalonSelect salons={businesses} value={salon.id} onChange={setChosen} />
      {/* Another salon has its own services and team: start again for it. */}
      <AddToSalon key={salon.id} salon={salon} person={person} own={own} onDone={onDone} />
    </div>
  );
}

function AddToSalon({
  salon,
  person,
  own,
  onDone,
}: {
  salon: ReturnType<typeof useActiveBusiness>["businesses"][number];
  person: boolean;
  own: boolean;
  onDone: () => void;
}) {
  const { t } = useTranslation("desk");
  const navigate = useNavigate();
  const currency = useActiveCurrency();
  const [ids] = useState([salon.id]);
  const services = useManagedServices(ids);
  const team = useManagedStaff(ids);

  if (services.isError || team.isError)
    return <p className="py-8 text-center text-lg">{t("load_error")}</p>;
  if (!services.data || !team.data) return <ListSkeleton />;

  const people = team.data.filter((p) => p.is_active);
  return (
    <Started
      make={() =>
        person
          ? newPerson(
              salon.id,
              team.data[0]?.title || "Barber",
              services.data.filter((s) => s.is_active),
            )
          : newService(
              serviceTypes(salon, services.data)[0],
              people.map((p) => p.id),
            )
      }
    >
      {(start) =>
        "assignments" in start ? (
          <PersonForm
            start={start}
            services={services.data
              .filter((s) => s.is_active)
              .map((s) => ({ id: s.id, name: s.name, price: Number(s.price) }))}
            currency={currency}
            onDone={(savedId) => {
              onDone();
              // A new person can't be booked without hours, so that is the next screen.
              if (savedId) void navigate({ to: "/admin/availability", search: { staff: savedId } });
            }}
          />
        ) : (
          <ServiceForm
            start={start}
            salon={salon}
            existing={services.data}
            people={people}
            currency={currency}
            own={own}
            onDone={onDone}
          />
        )
      }
    </Started>
  );
}

/** The empty form is made once: lists that refresh behind it must not start it again. */
function Started<T>({
  make,
  children,
}: {
  make: () => T;
  children: (start: T) => React.ReactNode;
}) {
  const [start] = useState(make);
  return children(start);
}
