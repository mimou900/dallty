import { createHmac, randomUUID } from "node:crypto";
import { getCookie, getRequest, setCookie } from "@tanstack/react-start/server";

import type { Db } from "@/integrations/supabase/db";
import { notThereYet } from "@/features/payments/server/money-settings.server";
import { clientIpFromHeaders } from "@/lib/server/rate-limit.server";

import { isRobot } from "./robot";

const DEVICE_COOKIE = "dallty_device";
const YEAR = 60 * 60 * 24 * 365;

export type BookingOrigin = { device: string; ip: string; look: string | null };

/** Turns programs away. Every booking also needs an account with a proven email. */
export function assertPerson() {
  if (isRobot(getRequest().headers)) throw new Error("UNAUTHORIZED_BOOKING");
}

/**
 * The device and the connection, scrambled: enough to count bookings, not to know who it is.
 * `look` is what the page says about the screen and the machine. It is the same in every browser
 * of a phone, but also on every phone of that model, so it only counts with the connection.
 */
export function bookingOrigin(look?: string): BookingOrigin {
  let device = getCookie(DEVICE_COOKIE);
  if (!device) {
    device = randomUUID();
    setCookie(DEVICE_COOKIE, device, {
      httpOnly: true,
      secure: import.meta.env.PROD,
      sameSite: "lax",
      path: "/",
      maxAge: YEAR,
    });
  }
  const scramble = (value: string) =>
    createHmac("sha256", process.env.SUPABASE_SERVICE_ROLE_KEY ?? "")
      .update(value)
      .digest("base64url");
  return {
    device: scramble(device),
    ip: scramble(clientIpFromHeaders(getRequest().headers)),
    look: look ? scramble(look) : null,
  };
}

/** Throws the limit that is reached: per salon, per hour or per day. */
export async function assertWithinLimits(
  supabaseAdmin: Db,
  customerId: string,
  businessId: string,
  origin: BookingOrigin,
) {
  const { data, error } = await supabaseAdmin.rpc("booking_limit_reached", {
    _customer_id: customerId,
    _business_id: businessId,
    _device_hash: origin.device,
    _ip_hash: origin.ip,
  });
  if (error) console.error("[booking-limits] check failed:", error.message);
  else if (data) throw new Error(data);
}

/** Turns away, for a while, someone who keeps taking times without ever coming. */
export async function assertNotPaused(
  supabaseAdmin: Db,
  customerId: string,
  origin: BookingOrigin,
) {
  const { data, error } = await supabaseAdmin.rpc("booking_pause", {
    _customer_id: customerId,
    _device_hash: origin.device,
    _look_hash: origin.look ?? "",
    _ip_hash: origin.ip,
  });
  if (error && !notThereYet(error)) console.error("[booking-limits] pause:", error.message);
  else if (data) throw new Error("BOOKING_PAUSED");
}

/** Kept 30 days, only to count. */
export async function rememberOrigin(supabaseAdmin: Db, bookingId: string, origin: BookingOrigin) {
  const row = { booking_id: bookingId, device_hash: origin.device, ip_hash: origin.ip };
  const first = await supabaseAdmin
    .from("booking_devices")
    .insert({ ...row, look_hash: origin.look });
  const { error } = notThereYet(first.error)
    ? await supabaseAdmin.from("booking_devices").insert(row)
    : first;
  if (error) console.error("[booking-limits] not remembered:", error.message);
  await supabaseAdmin
    .from("booking_devices")
    .delete()
    .lt("created_at", new Date(Date.now() - 30 * 86_400_000).toISOString());
}
