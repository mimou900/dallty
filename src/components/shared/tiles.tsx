import { type Icon } from "@/components/icons";

import { PropImage, propForService } from "@/components/shared/prop-image";
import { cn } from "@/lib/utils";

/** The kind of service, as its object on a quiet square. */
export function ServiceTile({
  category,
  className = "size-14",
}: {
  category?: string | null;
  className?: string;
}) {
  return (
    <span
      className={cn("grid shrink-0 place-items-center rounded-2xl bg-secondary p-1.5", className)}
    >
      <PropImage name={propForService(category)} className="size-full" />
    </span>
  );
}

/** A person: their photo, or their initial. */
export function Avatar({
  name,
  photo,
  className = "size-14 text-xl",
}: {
  name: string;
  photo?: string | null;
  className?: string;
}) {
  if (photo)
    return (
      <img
        src={photo}
        alt=""
        loading="lazy"
        className={cn("shrink-0 rounded-full object-cover", className)}
      />
    );
  return (
    <span
      aria-hidden
      className={cn(
        "grid shrink-0 place-items-center rounded-full bg-secondary font-semibold",
        className,
      )}
    >
      {name.trim().slice(0, 1).toUpperCase() || "?"}
    </span>
  );
}

/** An icon on a quiet square, for menus and settings. */
export function IconTile({
  icon: Icon,
  active,
  className = "size-11",
}: {
  icon: Icon;
  active?: boolean;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "grid shrink-0 place-items-center rounded-2xl",
        active ? "bg-primary-surface text-primary" : "bg-secondary",
        className,
      )}
    >
      <Icon weight="duotone" className="size-[56%]" />
    </span>
  );
}
