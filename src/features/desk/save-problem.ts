import type { NamespaceKeyMap } from "@/lib/i18n/keys.gen";

/** Why saving did not work, in words the owner can act on. */
export function saveProblem(err: unknown): NamespaceKeyMap["desk"] {
  const said = err instanceof Error ? err.message : "";
  if (said.includes("STAFF_LIMIT_REACHED")) return "team_limit";
  if (said.includes("PHOTO")) return "photo_failed";
  if (!navigator.onLine || /failed to fetch|networkerror|load failed/i.test(said))
    return "offline_error";
  return "error";
}
