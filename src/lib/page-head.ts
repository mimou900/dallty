import type { Lang } from "@/lib/dallty-content";
import type { NamespaceKeyMap } from "@/lib/i18n/keys.gen";
import type { NamespaceSnapshot } from "@/lib/i18n/loader";

/** The one address of the site: the version without "www" sends visitors here. */
export const SITE_URL = "https://www.dallty.com";

type Page =
  Extract<NamespaceKeyMap["metadata"], `${string}.title`> extends `${infer Name}.title`
    ? Name
    : never;

/** What the browser tab, Google and a shared link say about a page, in the visitor's language. */
export function pageHead(
  {
    context: { lang, i18nSeed },
  }: { context: { lang: Lang; i18nSeed: Partial<Record<Lang, NamespaceSnapshot>> } },
  page: Page,
  { hidden = false }: { hidden?: boolean } = {},
) {
  // From the root route's own data: the first page is named before the texts reach the cache.
  const read = (from: Lang) =>
    i18nSeed[from]?.metadata?.[page] as { title: string; text: string } | undefined;
  const { title, text } = read(lang) ?? read("en") ?? { title: "Dallty", text: "" };
  return {
    meta: [
      { title: title.includes("Dallty") ? title : `${title} | Dallty` },
      { name: "description", content: text },
      { property: "og:title", content: title },
      { property: "og:description", content: text },
      { property: "og:site_name", content: "Dallty" },
      { property: "og:image", content: `${SITE_URL}/landing/share.jpg` },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      { name: "twitter:image", content: `${SITE_URL}/landing/share.jpg` },
      // Personal pages have nothing for Google.
      ...(hidden ? [{ name: "robots", content: "noindex" }] : []),
    ],
  };
}
