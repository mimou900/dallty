import { createFileRoute } from "@tanstack/react-router";

import { supabase } from "@/integrations/supabase/client";
import type { Lang } from "@/lib/dallty-content";
import { LANGUAGES, localizedPath } from "@/lib/i18n";
import { SITE_URL } from "@/lib/page-head";

const PAGES = ["/", "/business", "/privacy", "/terms"];

const LANGS = LANGUAGES.map((l) => l.code);

const link = (path: string, lang: Lang) =>
  (SITE_URL + localizedPath(path, lang)).replace(/&/g, "&amp;");

/** The pages Google should know, each in its three languages. Salons that visitors can find, never a test one. */
export const Route = createFileRoute("/sitemap.xml")({
  server: {
    handlers: {
      GET: async () => {
        const { data, error } = await supabase
          .from("businesses")
          .select("slug")
          .eq("marketplace_status", "approved")
          .eq("is_test", false)
          .is("deleted_at", null)
          .eq("is_active", true)
          .order("slug")
          .limit(5000);
        if (error) return new Response("later", { status: 503, headers: { "retry-after": "600" } });
        const paths = [
          ...PAGES,
          ...data.map((salon) => `/business/${encodeURIComponent(salon.slug)}`),
        ];
        const urls = paths.flatMap((path) =>
          LANGS.map((lang) => {
            const others = LANGS.map(
              (l) => `<xhtml:link rel="alternate" hreflang="${l}" href="${link(path, l)}"/>`,
            );
            return `<url><loc>${link(path, lang)}</loc>${others.join("")}</url>`;
          }),
        );
        return new Response(
          `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">${urls.join("")}</urlset>`,
          {
            headers: {
              "content-type": "application/xml; charset=utf-8",
              "cache-control": "public, max-age=0, s-maxage=86400",
            },
          },
        );
      },
    },
  },
});
