import { useCallback, useEffect, useRef, useState } from "react";

import type { Coords } from "@/features/search/distance";
import { closestWilayas, inAlgeria, rememberWilaya } from "@/features/search/wilaya-places";
import { useLocationHelp } from "@/hooks/use-location-help";

export type GeoStatus = "idle" | "prompting" | "granted" | "denied" | "unsupported";
export type { Coords };

const POS_KEY = "dallty.geo.position";
const DENIED_KEY = "dallty.geo.denied";

function readStored(): Coords | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(POS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { lat: number; lng: number; at: number };
    if (Date.now() - parsed.at > 1000 * 60 * 30) return null;
    return { lat: parsed.lat, lng: parsed.lng };
  } catch {
    return null;
  }
}

/**
 * Said no before? The browser knows best: once the visitor allows it again in its settings, the
 * old answer no longer counts. Ours is only for browsers that cannot tell.
 */
async function permission(): Promise<PermissionState> {
  try {
    return (await navigator.permissions.query({ name: "geolocation" })).state;
  } catch {
    return window.localStorage.getItem(DENIED_KEY) === "1" ? "denied" : "prompt";
  }
}

/**
 * The browser's question never comes by itself on page load, only after a tap: most people refuse
 * a question they did not expect, and a refusal is final. When it was refused,
 * asking again says where to allow it: the browser will not show its window a second time.
 */
export function useUserLocation() {
  const [coords, setCoords] = useState<Coords | null>(null);
  const [status, setStatus] = useState<GeoStatus>("idle");
  const requestNow = useRef<(quiet?: boolean) => Promise<Coords | null>>(async () => null);

  useEffect(() => {
    const stored = readStored();
    if (stored) {
      setCoords(stored);
      setStatus("granted");
      return;
    }
    let current = true;
    void permission().then((state) => {
      if (!current) return;
      // They already said yes another day: nothing to ask, so their page is ready by itself.
      if (state === "granted") void requestNow.current(true);
      // Not over an answer given in the meantime.
      if (state === "denied") setStatus((now) => (now === "idle" ? "denied" : now));
    });
    return () => {
      current = false;
    };
  }, []);

  const help = useLocationHelp();
  const helpNow = useRef(help);
  helpNow.current = help;

  const request = useCallback(async (quiet = false): Promise<Coords | null> => {
    if (typeof window === "undefined" || !("geolocation" in navigator)) {
      setStatus("unsupported");
      return null;
    }
    const stored = readStored();
    if (stored) {
      setCoords(stored);
      setStatus("granted");
      return stored;
    }
    if (quiet && (await permission()) === "denied") {
      setStatus("denied");
      return null;
    }

    setStatus("prompting");
    const found = await new Promise<Coords | "refused" | "lost">((resolve) => {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const next = { lat: pos.coords.latitude, lng: pos.coords.longitude };
          window.localStorage.removeItem(DENIED_KEY);
          window.localStorage.setItem(POS_KEY, JSON.stringify({ ...next, at: Date.now() }));
          // Only the wilaya is kept for next time, never the exact place.
          if (inAlgeria(next)) rememberWilaya(closestWilayas(next)[0]);
          setCoords(next);
          setStatus("granted");
          resolve(next);
        },
        (err) => {
          if (err.code === err.PERMISSION_DENIED) {
            window.localStorage.setItem(DENIED_KEY, "1");
            setStatus("denied");
          } else {
            setStatus("idle");
          }
          resolve(err.code === err.PERMISSION_DENIED ? "refused" : "lost");
        },
        { enableHighAccuracy: false, timeout: 10000, maximumAge: 1000 * 60 * 10 },
      );
    });
    if (typeof found !== "string") return found;
    return !quiet && (await helpNow.current(found)) ? request() : null;
  }, []);
  requestNow.current = request;

  const clear = useCallback(() => {
    if (typeof window !== "undefined") window.localStorage.removeItem(POS_KEY);
    setCoords(null);
    setStatus("idle");
  }, []);

  return { coords, status, request, clear, enabled: Boolean(coords) };
}
