import { useState } from "react";

/** Brings a field into sight, with the cursor in it when it can be typed in. */
export function goToField(field: string) {
  // After the messages are drawn: they push the page down.
  requestAnimationFrame(() => {
    const box = [...document.querySelectorAll<HTMLElement>(`[data-field="${field}"]`)].at(-1);
    if (!box) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    box.scrollIntoView({ block: "center", behavior: calm ? "auto" : "smooth" });
    box
      .querySelector<HTMLElement>("input:not([type=file]), textarea, button")
      ?.focus({ preventScroll: true });
  });
}

/**
 * What a form still needs. `check` takes the fields in the order of the page: each one that is
 * wrong says so in place, and the page goes to the first of them.
 */
export function useMissing<Key extends string>() {
  const [problems, setProblems] = useState<Partial<Record<string, Key>>>({});

  return {
    count: Object.keys(problems).length,
    problem: (field: string): Key | null => problems[field] ?? null,
    check(rules: [field: string, problem: Key | false | "" | null | undefined][]) {
      const wrong = rules.filter((rule): rule is [string, Key] => Boolean(rule[1]));
      setProblems(Object.fromEntries(wrong));
      if (wrong.length) goToField(wrong[0][0]);
      return wrong.length === 0;
    },
    /** Once it is being answered, the message has done its work. */
    clear(field: string) {
      setProblems((now) => {
        if (!now[field]) return now;
        const { [field]: _, ...rest } = now;
        return rest;
      });
    },
  };
}
