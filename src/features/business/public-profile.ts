import type { Lang } from "@/lib/dallty-content";
import { SITE_URL } from "@/lib/page-head";

/** Readable part of a professional's link. Arabic-only names have no safe
 *  Latin spelling, so those links just start with "pro". */
function namePart(name: string) {
  return (
    name
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "pro"
  );
}

/** "Amina Belkacem" + id -> "amina-belkacem-1a2b3c4d". The name is only there
 *  for people; the first 8 characters of the id find the profile. */
export function proParam(name: string, id: string) {
  return `${namePart(name)}-${id.slice(0, 8)}`;
}

/** The id range a professional link can mean, or null for a malformed link. */
export function proIdRange(param: string): { from: string; to: string } | null {
  const prefix = /(?:^|-)([0-9a-f]{8})$/i.exec(param)?.[1]?.toLowerCase();
  if (!prefix) return null;
  return {
    from: `${prefix}-0000-0000-0000-000000000000`,
    to: `${prefix}-ffff-ffff-ffff-ffffffffffff`,
  };
}

/** Links typed in by salons: only real web addresses, never `javascript:`. */
export function safeUrl(value: string | null | undefined): string | null {
  const raw = value?.trim();
  if (!raw) return null;
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
  } catch {
    return null;
  }
}

const FALLBACK_DESCRIPTION: Record<Lang, string> = {
  en: "See services, prices and reviews, then book online.",
  fr: "Découvrez les prestations, les prix et les avis, puis réservez en ligne.",
  ar: "شاهد الخدمات والأسعار والتقييمات، ثم احجز عبر الإنترنت.",
};

/** What WhatsApp, Facebook, TikTok and Google show for a shared profile. */
export function profileHead({
  lang,
  title,
  description,
  image,
  path,
  jsonLd,
}: {
  lang: Lang;
  title: string;
  description: string | null | undefined;
  image: string | null | undefined;
  path: string;
  jsonLd: Record<string, unknown>;
}) {
  const text = (description?.trim() || FALLBACK_DESCRIPTION[lang]).replace(/\s+/g, " ");
  const summary = text.length > 160 ? `${text.slice(0, 157).trimEnd()}...` : text;
  const picture = new URL(image || "/icon-512.png", SITE_URL).href;
  const url = SITE_URL + path;
  return {
    meta: [
      { title: `${title} | Dallty` },
      { name: "description", content: summary },
      { property: "og:title", content: title },
      { property: "og:description", content: summary },
      { property: "og:image", content: picture },
      { property: "og:url", content: url },
      { property: "og:site_name", content: "Dallty" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:image", content: picture },
    ],
    scripts: [
      {
        type: "application/ld+json",
        // Names and descriptions are user text: "<" must never close the tag.
        children: JSON.stringify({
          "@context": "https://schema.org",
          url,
          image: picture,
          ...jsonLd,
        }).replace(/</g, "\\u003c"),
      },
    ],
  };
}
