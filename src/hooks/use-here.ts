import { useState } from "react";

import { useLocationHelp } from "@/hooks/use-location-help";

/** The phone's own position, asked only when the person taps. */
export function useHere(onFound: (at: { latitude: number; longitude: number }) => void) {
  const [locating, setLocating] = useState(false);
  const [lost, setLost] = useState(false);
  const help = useLocationHelp();

  function locate() {
    setLost(false);
    if (!navigator.geolocation) return setLost(true);
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        onFound({ latitude: coords.latitude, longitude: coords.longitude });
        setLocating(false);
      },
      (err) => {
        setLocating(false);
        void help(err.code === err.PERMISSION_DENIED ? "refused" : "lost").then((again) =>
          again ? locate() : setLost(true),
        );
      },
      { enableHighAccuracy: true, timeout: 15_000 },
    );
  }
  return { locating, lost, locate };
}
