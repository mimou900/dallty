import { createContext, useCallback, useContext, useRef } from "react";
import { useBlocker, useRouter } from "@tanstack/react-router";

import { ask } from "@/lib/ask";
import { useTranslation } from "@/lib/i18n/hooks";

/** The full page a form is drawn in, as written in the browser history. */
export const PageId = createContext<string | null>(null);

/**
 * Leaving a form with changes asks what to do with them: save, throw away, or stay. Call the
 * returned function once they are saved, so leaving is free again.
 */
export function useUnsaved(dirty: boolean, save: () => void) {
  const { t } = useTranslation("desk");
  const router = useRouter();
  const page = useContext(PageId);
  const saved = useRef(false);

  useBlocker({
    shouldBlockFn: async ({ current, next, action }) => {
      if (!dirty || saved.current) return false;
      const pages = router.history.location.state.pages ?? [];
      // Another page opened on top of the form, or closing: the form itself stays where it is.
      if ((pages.at(-1) ?? null) !== page) return false;
      const samePlace =
        next.pathname === current.pathname &&
        JSON.stringify(next.search) === JSON.stringify(current.search);
      if (samePlace && action !== "BACK" && action !== "GO") return false;
      const answer = await ask({
        title: t("unsaved_title"),
        text: t("unsaved_text"),
        answers: [
          { value: "save", label: t("unsaved_save"), look: "lime" },
          { value: "drop", label: t("unsaved_drop"), look: "outline" },
          { value: "stay", label: t("unsaved_stay"), look: "outline" },
        ],
      });
      if (answer === "save") save();
      return answer !== "drop";
    },
    enableBeforeUnload: () => dirty && !saved.current,
  });

  return useCallback(() => {
    saved.current = true;
  }, []);
}
