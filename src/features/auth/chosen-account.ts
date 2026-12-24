/**
 * The account someone picked for their salon during this visit, so the question "which account?"
 * is asked once. Forgotten when the page is reloaded: asking again is harmless.
 */
let chosen: string | null = null;

export function chooseAccount(userId: string) {
  chosen = userId;
}

export function isChosenAccount(userId: string) {
  return chosen === userId;
}
