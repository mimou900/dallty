const MAX_SIDE = 1600;
const MAX_BYTES = 5 * 1024 * 1024;

/** Phone photos are often over the 5 MB upload limit: make them smaller here so
 *  nobody has to know what a megabyte is. Null when the file can't be used. */
export async function shrinkPhoto(file: File): Promise<File | null> {
  if (!file.type.startsWith("image/")) return null;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && file.size < 1024 * 1024 && file.type === "image/webp") return file;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    // WebP keeps transparent logos transparent; browsers without it give PNG.
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/webp", 0.85));
    if (!blob) throw new Error("no blob");
    const ext = blob.type.split("/")[1];
    return new File([blob], `${file.name.replace(/\.\w+$/, "")}.${ext}`, { type: blob.type });
  } catch {
    return file.size <= MAX_BYTES ? file : null;
  }
}
