import type { Lang } from "@/lib/i18n";
import type { NamespaceKeyMap } from "@/lib/i18n/keys.gen";

/**
 * Server-side translation resolver for emails — deliberately NOT the useTranslation() hook,
 * since emails are rendered outside any React context/provider (send-email.ts calls
 * `render(element)` directly, no <I18nProvider> wraps it). The texts are loaded here and not by
 * lib/i18n/loader.ts, so they never become a file the browser can download. Mirrors hooks.ts's getPath/interpolate exactly, so
 * `{{var}}` interpolation behaves identically to the rest of the app's i18n.
 */

function getPath(obj: Record<string, unknown>, path: string): unknown {
  return path.split(".").reduce<unknown>((acc, part) => {
    if (acc && typeof acc === "object") return (acc as Record<string, unknown>)[part];
    return undefined;
  }, obj);
}

function interpolate(template: string, vars?: Record<string, string | number>): string {
  if (!vars) return template;
  return template.replace(/\{\{(\w+)\}\}/g, (_, name) =>
    name in vars ? String(vars[name]) : `{{${name}}}`,
  );
}

const texts = import.meta.glob<{ default: Record<string, unknown> }>("/locales/*/emails.json");

export async function getEmailNamespace(lang: Lang): Promise<Record<string, unknown>> {
  const load = texts[`/locales/${lang}/emails.json`] ?? texts["/locales/en/emails.json"];
  return (await load()).default;
}

export function tEmail(
  dict: Record<string, unknown>,
  key: NamespaceKeyMap["emails"],
  vars?: Record<string, string | number>,
): string {
  const value = getPath(dict, key);
  if (typeof value === "string") return interpolate(value, vars);
  return key as string;
}
