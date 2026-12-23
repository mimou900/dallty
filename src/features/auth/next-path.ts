/** Only a page of this site. Browsers read "/\\" like "//", and drop tabs and line breaks. */
export function isSafePath(path: string | null | undefined): path is string {
  if (!path || !path.startsWith("/") || path.startsWith("//")) return false;
  // eslint-disable-next-line no-control-regex
  return !/[\\\u0000-\u001f]/.test(path);
}
