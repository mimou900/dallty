import { ask } from "@/lib/ask";
import { useTranslation } from "@/lib/i18n/hooks";

/** Which way to the switch: it is not in the same place on every device. */
function device() {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(ua) || (/Mac/.test(ua) && navigator.maxTouchPoints > 1)) return "ios";
  return /Android/.test(ua) ? "android" : "computer";
}

/**
 * Once refused, the browser never asks again by itself, and nothing on the page can make it. So
 * we say where the switch is, each time the position is needed. True: they want to try again.
 */
export function useLocationHelp() {
  const { t } = useTranslation("marketplace");
  return async (why: "refused" | "lost") =>
    (await ask({
      title: t(why === "refused" ? "geo_off_title" : "geo_lost_title"),
      text: t(why === "refused" ? `geo_off_${device()}` : "geo_lost_text"),
      answers: [
        { value: "again", label: t("geo_again"), look: "lime" },
        { value: "no", label: t("geo_not_now") },
      ],
    })) === "again";
}
