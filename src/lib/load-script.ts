const loading = new Map<string, Promise<void>>();

/** Adds an outside script once, however many components ask for it. A failed one can be retried. */
export function loadScript(src: string): Promise<void> {
  const known = loading.get(src);
  if (known) return known;
  const promise = new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = src;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      loading.delete(src);
      script.remove();
      reject(new Error(`Could not load ${new URL(src).host}`));
    };
    document.head.appendChild(script);
  });
  loading.set(src, promise);
  return promise;
}
