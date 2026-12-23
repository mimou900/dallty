export const STEP_KEYS = [
  "step_service",
  "step_specialist",
  "step_date",
  "step_time",
  "step_info",
  "step_confirm",
] as const;

export type TabId = "overview" | "book" | "reviews";

/** What a link to a salon page can ask for. */
export type BusinessPageSearch = {
  book?: boolean;
  tab?: TabId;
  /** Pre-picked by "Book again" and by a specialist's own page. */
  service?: string;
  staff?: string;
};
