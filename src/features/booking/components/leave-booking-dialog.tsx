import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useTranslation } from "@/lib/i18n/hooks";
import type { BookingFlow } from "@/features/booking/use-booking-flow";

export function LeaveBookingDialog({ flow }: { flow: BookingFlow }) {
  const { t: tc } = useTranslation("client");
  const { exitBlocker } = flow;

  return (
    <AlertDialog
      open={exitBlocker.status === "blocked"}
      onOpenChange={(open) => !open && exitBlocker.reset?.()}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{tc("leave_without_finishing")}</AlertDialogTitle>
          <AlertDialogDescription>
            {tc("your_appointment_isnt_confirmed_yet_if")}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => exitBlocker.proceed?.()}>
            {tc("leave")}
          </AlertDialogCancel>
          <AlertDialogAction onClick={() => exitBlocker.reset?.()}>
            {tc("continue_booking")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
