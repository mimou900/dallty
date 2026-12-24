import { useEffect, useRef } from "react";

/**
 * False once the screen it belongs to is gone. Something saved in the background must not open or
 * close a page for someone who has already moved on.
 */
export function useAlive() {
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  return alive;
}
