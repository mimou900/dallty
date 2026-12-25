import type { NamespaceKeyMap } from "@/lib/i18n/keys.gen";

/**
 * Maps the server's machine-readable booking error codes (booking-engine.functions.ts
 * BOOKING_ERROR_CODES) to a localized, customer-facing message (en/fr/ar via booking.json's
 * "hold" namespace). Never shows a raw error, RPC name, or Postgres detail to the customer —
 * an unrecognized code (including a bare network failure) falls back to a generic message
 * rather than leaking internals.
 */
/**
 * Pulls a clean BOOKING_ERROR_CODES string out of a rejected mutation. The server throws
 * plain `new Error("HOLD_EXPIRED")`-style codes, but depending on how the response crossed
 * the server-fn RPC boundary, `error.message` sometimes arrives as a JSON-stringified
 * payload (`{"message":"HOLD_EXPIRED",...}`) instead of the bare code — when that happened,
 * the raw JSON blob never matched any switch case, silently fell through to the
 * "NETWORK_ERROR" default below, and showed "check your internet" for what was actually a
 * real, specific booking error (expired hold, unavailable slot, etc.) with the customer
 * still fully connected. Unwrap one layer of JSON before giving up.
 */
export function extractBookingErrorCode(error: unknown): string {
  // A real fetch-layer failure — the request never reached the server at all — is the one
  // case "check your internet" is actually true for.
  if (error instanceof TypeError && /fetch|network|load failed/i.test(error.message)) {
    return "NETWORK_ERROR";
  }
  const raw = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  const trimmed = raw.trim();
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    try {
      const parsed = JSON.parse(trimmed) as { message?: unknown };
      if (typeof parsed.message === "string" && parsed.message) return parsed.message;
    } catch {
      /* not JSON — use the raw string as-is */
    }
  }
  return trimmed || "UNKNOWN_ERROR";
}

export function bookingErrorMessage(
  code: string,
  tb: (key: NamespaceKeyMap["booking"]) => string,
): string {
  switch (code) {
    case "SLOT_UNAVAILABLE":
      return tb("hold.error_slot_unavailable");
    case "PHONE_REQUIRED":
      return tb("hold.error_phone_required");
    case "HOLD_EXPIRED":
      return tb("hold.error_hold_expired");
    case "BOOKING_NOT_FOUND":
      return tb("hold.error_booking_not_found");
    case "UNAUTHORIZED_BOOKING":
      return tb("hold.error_unauthorized");
    case "BOOKING_ALREADY_CONFIRMED":
      return tb("hold.error_already_confirmed");
    case "SPECIALIST_UNAVAILABLE":
      return tb("hold.error_specialist_unavailable");
    case "NO_ELIGIBLE_SPECIALIST":
      return tb("hold.error_no_eligible_specialist");
    case "BUSINESS_CLOSED":
      return tb("hold.error_business_closed");
    case "BUSINESS_FULL":
      return tb("hold.error_business_full");
    case "BOOKING_HORIZON_EXCEEDED":
      return tb("hold.error_horizon_exceeded");
    case "MINIMUM_NOTICE_REQUIRED":
      return tb("hold.error_minimum_notice");
    case "BOOKING_LIMIT_REACHED":
      return tb("hold.error_limit_reached");
    case "BOOKING_LIMIT_SALON":
      return tb("hold.error_limit_salon");
    case "BOOKING_LIMIT_HOUR":
      return tb("hold.error_limit_hour");
    case "BOOKING_LIMIT_DAY":
      return tb("hold.error_limit_day");
    case "BOOKING_PAUSED":
      return tb("hold.error_paused");
    case "BOOKING_DEPOSIT_NEEDED":
      return tb("hold.error_deposit");
    case "BOOKING_MOVES_OVER":
      return tb("hold.error_moves");
    case "INVALID_BOOKING_CONTEXT":
      return tb("hold.error_invalid_context");
    case "CUSTOMER_ACCOUNT_REQUIRED":
      return tb("hold.error_customer_account_required");
    case "NETWORK_ERROR":
      return tb("hold.error_network");
    default:
      return tb("hold.error_generic");
  }
}
