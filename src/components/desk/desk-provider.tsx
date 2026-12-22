import { createContext, useContext, useMemo, useState, type ReactNode } from "react";

import { AddAppointmentSheet, type AddDefaults } from "@/components/desk/add-appointment-sheet";
import { AppointmentSheet, type SheetStep } from "@/components/desk/appointment-sheet";
import type { Appointment } from "@/lib/desk";

type DeskActions = {
  /** Opens "Add appointment", already filled with what is known. */
  add: (defaults?: AddDefaults) => void;
  open: (appointment: Appointment, step?: SheetStep) => void;
};

const DeskContext = createContext<DeskActions>({ add: () => {}, open: () => {} });
export const useDeskActions = () => useContext(DeskContext);

/** The two windows of the desk, available from every page. */
export function DeskProvider({ children }: { children: ReactNode }) {
  const [adding, setAdding] = useState<{ n: number; defaults: AddDefaults } | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [viewed, setViewed] = useState<{
    n: number;
    appointment: Appointment;
    step: SheetStep;
  } | null>(null);
  const [viewOpen, setViewOpen] = useState(false);

  const actions = useMemo<DeskActions>(
    () => ({
      add: (defaults = {}) => {
        setViewOpen(false);
        setAdding((prev) => ({ n: (prev?.n ?? 0) + 1, defaults }));
        setAddOpen(true);
      },
      open: (appointment, step = "details") => {
        setViewed((prev) => ({ n: (prev?.n ?? 0) + 1, appointment, step }));
        setViewOpen(true);
      },
    }),
    [],
  );

  return (
    <DeskContext.Provider value={actions}>
      {children}
      {adding && (
        <AddAppointmentSheet
          key={adding.n}
          open={addOpen}
          onOpenChange={setAddOpen}
          defaults={adding.defaults}
        />
      )}
      {viewed && (
        <AppointmentSheet
          key={viewed.n}
          appointment={viewed.appointment}
          initialStep={viewed.step}
          open={viewOpen}
          onOpenChange={setViewOpen}
        />
      )}
    </DeskContext.Provider>
  );
}
