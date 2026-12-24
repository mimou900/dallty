import type { ReactNode } from "react";

import { ChevronRight, type Icon } from "@/components/icons";
import { IconTile } from "@/components/shared/tiles";

/** Rows of pages under a plain title: what each one is called, and what it is for. */
export function RowGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="mb-2 px-1 font-semibold text-muted-foreground">{title}</h2>
      <ul className="divide-y overflow-hidden rounded-3xl border bg-card">{children}</ul>
    </section>
  );
}

/** Goes inside the link of a row. */
export function RowBody({ icon, label, about }: { icon: Icon; label: string; about: string }) {
  return (
    <>
      <IconTile icon={icon} className="size-12 shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="block text-lg font-semibold leading-snug">{label}</span>
        <span className="block text-sm text-muted-foreground">{about}</span>
      </span>
      <ChevronRight aria-hidden className="size-5 shrink-0 text-muted-foreground rtl:rotate-180" />
    </>
  );
}

export const ROW =
  "flex min-h-18 items-center gap-3 px-3 py-2.5 transition-colors hover:bg-secondary";
