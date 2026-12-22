import { useState } from "react";

/** The phone's own position, asked only when the person taps. */
export function useHere(onFound: (at: { latitude: number; longitude: number }) => void) {
  const [locating, setLocating] = useState(false);
  const [lost, setLost] = useState(false);

  function locate() {
    setLost(false);
    if (!navigator.geolocation) return setLost(true);
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        onFound({ latitude: coords.latitude, longitude: coords.longitude });
        setLocating(false);
      },
      () => {
        setLost(true);
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 15_000 },
    );
  }
  return { locating, lost, locate };
}
