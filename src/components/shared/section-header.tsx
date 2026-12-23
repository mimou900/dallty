import { Link } from "@tanstack/react-router";

import { DEFAULT_SEARCH } from "@/features/search/search-params";

export function SectionHeader({ title, seeAllLabel }: { title: string; seeAllLabel?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <h2 className="text-h2 text-balance">{title}</h2>
      {seeAllLabel && (
        <Link
          to="/search"
          search={DEFAULT_SEARCH}
          className="-my-2 shrink-0 py-2 font-semibold text-foreground underline-offset-4 hover:underline"
        >
          {seeAllLabel}
        </Link>
      )}
    </div>
  );
}
