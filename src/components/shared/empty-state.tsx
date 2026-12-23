import type { ReactNode } from "react";

import { PropImage, type PropName } from "@/components/shared/prop-image";

/** One empty state for every list: what is missing, and the one useful next step. */
export function EmptyState({
  prop,
  title,
  subtitle,
  action,
}: {
  prop: PropName;
  title: string;
  subtitle?: string;
  action?: ReactNode;
}) {
  return (
    <div className="mx-auto flex max-w-sm flex-col items-center py-12 text-center sm:py-16">
      <PropImage name={prop} className="size-44 sm:size-52" />
      <h2 className="text-h3 mt-3 text-balance">{title}</h2>
      {subtitle && <p className="mt-2 text-pretty text-muted-foreground">{subtitle}</p>}
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}
