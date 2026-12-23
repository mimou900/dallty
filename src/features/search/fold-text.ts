/** Lower-cases and strips accents, so "bejaia" finds "Béjaïa" and "alger"
 *  typed on any keyboard still matches. Arabic letters are untouched. */
export function foldText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[\u2019']/g, "")
    .toLowerCase()
    .trim();
}
