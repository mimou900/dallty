import { createServerFn } from "@tanstack/react-start";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const MAX_BYTES = 2 * 1024 * 1024;
const EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

/**
 * Copies the photo of the client's Google account into their profile, once, when they have none.
 * Our own copy, because the site only shows pictures from its own storage, and Google's address
 * would tell Google who looks at it. Apple never gives a photo.
 *
 * The address comes from the account itself and must be Google's, so nobody can make the server
 * fetch anything else.
 */
export const importSocialPhoto = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ path: string | null }> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const none = { path: null };
    const { data } = await supabaseAdmin.auth.admin.getUserById(context.userId);
    const google = data.user?.identities?.find((i) => i.provider === "google")?.identity_data;
    const address = google?.avatar_url ?? google?.picture;
    if (typeof address !== "string" || !URL.canParse(address)) return none;
    const url = new URL(address);
    if (url.protocol !== "https:" || !url.hostname.endsWith(".googleusercontent.com")) return none;
    // Google gives a 96 pixel picture unless a size is asked for.
    url.pathname = url.pathname.replace(/=s\d+-c$/, "=s512-c");

    try {
      const photo = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(8000) });
      const type = photo.headers.get("content-type")?.split(";")[0] ?? "";
      if (!photo.ok || !EXT[type]) return none;
      const bytes = await photo.arrayBuffer();
      if (bytes.byteLength > MAX_BYTES) return none;

      const path = `${context.userId}/google.${EXT[type]}`;
      const { error } = await supabaseAdmin.storage
        .from("avatars")
        .upload(path, bytes, { contentType: type, upsert: true });
      if (error) return none;
      // Only while there is still no photo: one chosen in the meantime stays.
      await supabaseAdmin
        .from("profiles")
        .update({ avatar_url: path })
        .eq("id", context.userId)
        .is("avatar_url", null);
      return { path };
    } catch {
      return none;
    }
  });
