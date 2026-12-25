import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { extname, join } from "node:path";

import { KEEP, storedPictures, uploadAddress, type StoreKey } from "./picture-store.server";

const FOLDERS = ["props", "hero", "salons", "landing"];
const TYPES: Record<string, string> = {
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".jpg": "image/jpeg",
  ".png": "image/png",
};

/**
 * Copies the pictures of `public/` to the bucket, only those it does not have yet. Runs while the
 * site is built and stops the build on a failure: the site must never point at a missing picture.
 */
export async function sendPictures(key: StoreKey) {
  const stored = await storedPictures(key);
  const names = (
    await Promise.all(
      FOLDERS.map(async (folder) =>
        (await readdir(join("public", folder))).map((file) => `${folder}/${file}`),
      ),
    )
  ).flat();

  let sent = 0;
  const next = async (): Promise<void> => {
    const name = names.pop();
    if (!name) return;
    const type = TYPES[extname(name)];
    if (type) {
      const bytes = await readFile(join("public", name));
      if (stored.get(name) !== createHash("md5").update(bytes).digest("hex")) {
        const response = await fetch(uploadAddress(key, name, type, bytes.length), {
          method: "PUT",
          headers: { "content-type": type, "cache-control": KEEP },
          body: bytes,
        });
        if (!response.ok) throw new Error(`Picture ${name} refused: ${response.status}`);
        sent++;
      }
    }
    return next();
  };
  await Promise.all(Array.from({ length: 8 }, next));
  console.log(`[pictures] ${sent} sent to the bucket, ${stored.size} were there`);
}
