import type { DepositRule } from "@/features/booking/deposit";

export // ============================================================
// Booking state machine (Project 10): IDLE -> HOLDING -> HELD -> CONFIRMING -> SUCCESS,
// with HOLD_EXPIRED / SLOT_UNAVAILABLE / ERROR side exits. The browser never decides
// availability, price, or booking status — every transition here reflects a server
// response, never an optimistic local guess.
// ============================================================
type BookingPhase =
  | "idle"
  | "holding"
  | "held"
  | "confirming"
  | "success"
  | "hold_expired"
  | "slot_unavailable"
  | "account_blocked"
  | "error";

export type HoldState = {
  holdId: string;
  reference: string;
  staffId: string;
  expiresAt: string;
  totalPrice: number;
  currency: string;
  /** They cancelled too often or did not come: something is paid first. */
  deposit?: DepositRule | null;
};
