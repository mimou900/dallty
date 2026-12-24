import { Link } from "@tanstack/react-router";

import { DEFAULT_SEARCH } from "@/features/search/search-params";

export function SectionHeader({
  title,
  seeAllLabel,
  search = DEFAULT_SEARCH,
}: {
  title: string;
  seeAllLabel?: string;
  /** What "see all" opens; every salon if not said. */
  search?: typeof DEFAULT_SEARCH;
}) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <h2 className="text-h2 text-balance">{title}</h2>
      {seeAllLabel && (
        <Link
          to="/search"
          search={search}
          className="-my-2 shrink-0 py-2 font-semibold text-foreground underline-offset-4 hover:underline"
        >
          {seeAllLabel}
        </Link>
      )}
    </div>
  );
}
