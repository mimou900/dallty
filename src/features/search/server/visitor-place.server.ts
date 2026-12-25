import { createHmac, timingSafeEqual } from "node:crypto";
import { getCookie, getRequest, setCookie } from "@tanstack/react-start/server";

import type { Db } from "@/integrations/supabase/db";
import {
  centreOf,
  closestWilayas,
  inAlgeria,
  isWilaya,
  PLACE_COOKIE,
} from "@/features/search/wilaya-places";
import type { Coords } from "@/features/search/distance";
import { assertRateLimit, clientIpFromHeaders } from "@/lib/server/rate-limit.server";
import { logSecurityEvent } from "@/lib/server/security-event.server";

/** Nobody books a haircut in five wilayas on the same day: that is someone copying the list. */
export const WILAYAS_A_DAY = 4;
const SEEN_COOKIE = "dallty_seen";
const DAY = 24 * 60 * 60;

/**
 * - `position`: their phone said it, and they agreed;
 * - `chosen`: they picked the wilaya, now or another day;
 * - `guess`: read from the internet connection, which is often the wilaya next door;
 * - `unknown`: abroad, or nothing to go by.
 */
export type PlaceSource = "position" | "chosen" | "guess" | "unknown";
export type Place = { wilaya: number; source: PlaceSource };

/** Where most salons are, for whoever we know nothing about. */
const DEFAULT_WILAYA = 16;

export function visitorPlace(asked: { near?: Coords; wilaya?: number }): Place {
  if (asked.near) return { wilaya: closestWilayas(asked.near)[0], source: "position" };
  if (isWilaya(asked.wilaya)) return { wilaya: asked.wilaya, source: "chosen" };
  const kept = Number(getCookie(PLACE_COOKIE));
  if (isWilaya(kept)) return { wilaya: kept, source: "chosen" };

  const headers = getRequest()?.headers;
  if (headers?.get("x-vercel-ip-country") === "DZ") {
    const at = {
      lat: Number(headers.get("x-vercel-ip-latitude") || NaN),
      lng: Number(headers.get("x-vercel-ip-longitude") || NaN),
    };
    if (inAlgeria(at)) return { wilaya: closestWilayas(at)[0], source: "guess" };
    // The region code is the official number of the wilaya, up to 58.
    const region = Number(headers.get("x-vercel-ip-country-region"));
    if (isWilaya(region)) return { wilaya: region, source: "guess" };
  }
  return { wilaya: DEFAULT_WILAYA, source: "unknown" };
}

const sign = (text: string) =>
  createHmac("sha256", process.env["SUPABASE_SERVICE_ROLE_KEY"] ?? "")
    .update(`seen-wilayas:${text}`)
    .digest("base64url");

/** "2026-12-25.16-25.signature": what this device looked at today. Changed by hand: starts over. */
export function readSeen(value: string | undefined, today: string): number[] {
  const [day, list, mark] = (value ?? "").split(".");
  if (day !== today || !list || !mark) return [];
  const real = Buffer.from(sign(`${day}.${list}`));
  const given = Buffer.from(mark);
  if (real.length !== given.length || !timingSafeEqual(real, given)) return [];
  return list.split("-").map(Number).filter(isWilaya);
}

export const writeSeen = (seen: number[], today: string) => {
  const text = `${today}.${seen.join("-")}`;
  return `${text}.${sign(text)}`;
};

/**
 * Whether this visitor may see the salons of one more wilaya today. Counted per device: in Algeria
 * thousands of phones share one address, so the address only stops who throws the cookie away.
 */
export async function mayOpenWilaya(db: Db, wilaya: number): Promise<boolean> {
  const today = new Date().toISOString().slice(0, 10);
  const seen = readSeen(getCookie(SEEN_COOKIE), today);
  if (seen.includes(wilaya)) return true;

  const ip = clientIpFromHeaders(getRequest()?.headers ?? new Headers());
  if (seen.length >= WILAYAS_A_DAY) {
    await logSecurityEvent(db, {
      actorId: null,
      action: "security.many_wilayas",
      targetType: "marketplace_search",
      ip,
      riskLevel: "medium",
      outcome: "blocked",
      details: { seen, asked: wilaya },
    });
    return false;
  }
  try {
    await assertRateLimit(db, `new_wilaya:${ip}`, 60, 60);
  } catch {
    return false;
  }
  setCookie(SEEN_COOKIE, writeSeen([...seen, wilaya], today), {
    httpOnly: true,
    secure: process.env["NODE_ENV"] === "production",
    sameSite: "lax",
    path: "/",
    maxAge: DAY,
  });
  return true;
}

/** A box around a point, and how far from it counts. Wilayas of the south are huge. */
export function boxAround(at: Coords, km: number) {
  const lat = km / 111;
  const lng = km / (111 * Math.cos((at.lat * Math.PI) / 180));
  return {
    _min_lat: at.lat - lat,
    _max_lat: at.lat + lat,
    _min_lng: at.lng - lng,
    _max_lng: at.lng + lng,
  };
}
export const reachOf = (wilaya: number) => (centreOf(wilaya).lat > 34.5 ? 130 : 500);
