import { toast } from "sonner";

/** The phone's own share menu, or a copied link where there is none. */
export async function shareLink(path: string, title: string, copied: string) {
  const url = window.location.origin + path;
  if (navigator.share) {
    // Rejects when the person closes the menu, which is not an error.
    await navigator.share({ title, url }).catch(() => undefined);
    return;
  }
  try {
    await navigator.clipboard.writeText(url);
    toast.success(copied);
  } catch {
    toast(url);
  }
}
