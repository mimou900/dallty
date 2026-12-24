import { lazy, type ComponentType } from "react";

import { useTranslation } from "@/lib/i18n/hooks";

function MapUnavailable() {
  const { t } = useTranslation("marketplace");
  return (
    <div className="grid size-full min-h-56 place-items-center rounded-3xl bg-primary-surface p-6 text-center font-semibold">
      {t("map_unavailable")}
    </div>
  );
}

/**
 * Maps are by far the heaviest thing we load, so they always come after the page, never with it.
 * On a bad connection one may not arrive: it is asked for twice, then a line says so. The list,
 * the salon or the form around it keeps working.
 */
export function lazyMap<P extends object>(load: () => Promise<{ default: ComponentType<P> }>) {
  return lazy<ComponentType<P>>(() =>
    load()
      .catch(load)
      .catch(() => ({ default: MapUnavailable })),
  );
}
