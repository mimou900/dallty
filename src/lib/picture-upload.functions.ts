import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { PICTURES_ORIGIN } from "@/lib/pictures";

const EXT = { "image/webp": "webp", "image/jpeg": "jpg", "image/png": "png" } as const;

/**
 * Where a signed-in person may store one salon picture, and the address it will have. The file
 * goes straight from their phone to the bucket. Null without a bucket: the caller then uses the
 * storage of the database.
 */
export const pictureUpload = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: { type: string; size: number }) =>
    z
      .object({
        type: z.enum(["image/webp", "image/jpeg", "image/png"]),
        size: z
          .number()
          .int()
          .min(1)
          .max(5 * 1024 * 1024),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { KEEP, storeKey, uploadAddress } = await import("@/lib/server/picture-store.server");
    const key = storeKey();
    if (!key) return null;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { assertRateLimit } = await import("@/lib/server/rate-limit.server");
    await assertRateLimit(supabaseAdmin, `picture_upload:${context.userId}`, 120, 60);
    const name = `uploads/${context.userId}/${crypto.randomUUID()}.${EXT[data.type]}`;
    return {
      put: uploadAddress(key, name, data.type, data.size),
      headers: { "content-type": data.type, "cache-control": KEEP },
      url: `${PICTURES_ORIGIN}/${name}`,
    };
  });
