/** Where the pictures live: a Cloudflare bucket behind our own name (see `picture-store.server.ts`). */
export const PICTURES_ORIGIN = "https://img.dallty.com";

/** On when the site was built with the key of the bucket, which is also when it was filled. */
export const stored = import.meta.env.VITE_PICTURES_STORED === "true";

const OURS = /^(?:https:\/\/(?:www\.)?dallty\.com)?(\/(?:props|hero|salons|landing)\/.+)$/;

/**
 * The address to show a picture from. A picture that ships with the site comes from the bucket;
 * any other address stays as it is. Without the bucket (on a computer, in tests) the site serves
 * its own.
 */
export function picture(address: string, fromStore = stored): string {
  const path = fromStore ? address.match(OURS)?.[1] : undefined;
  return path ? PICTURES_ORIGIN + path : address;
}
