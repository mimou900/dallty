import type { LucideIcon } from "lucide-react";

import { PropImage, propForService, type PropName } from "@/components/dallty/prop-image";
import { cn } from "@/lib/utils";

/** The soft colours of the app (see `tone` in styles.css). Yellow is left out on purpose:
 *  it always means "waiting for an answer". */
const TONES = [
  "tone-pink",
  "tone-sky",
  "tone-coral",
  "tone-lilac",
  "tone-teal",
  "tone-green",
  "tone-indigo",
  "tone-sand",
] as const;
export type Tone = (typeof TONES)[number];

/** One colour per service, in the order they were created, so a salon's calendar never ends
 *  up all one colour and a service keeps its colour everywhere. */
export function serviceTones(
  services: { id: string; business_id: string; created_at: string }[] | undefined,
): Map<string, Tone> {
  const next = new Map<string, number>();
  const out = new Map<string, Tone>();
  for (const s of [...(services ?? [])].sort(
    (a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id),
  )) {
    const i = next.get(s.business_id) ?? 0;
    out.set(s.id, TONES[i % TONES.length]);
    next.set(s.business_id, i + 1);
  }
  return out;
}

export function toneAt(i: number): Tone {
  return TONES[i % TONES.length];
}

/** The same person always gets the same colour. */
export function toneOf(text: string): Tone {
  let h = 0;
  for (const c of text) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return TONES[h % TONES.length];
}

/** A picture of the service on its colour. */
export function ServiceTile({
  category,
  prop,
  tone,
  className = "size-14",
}: {
  category?: string | null;
  prop?: PropName;
  tone: Tone;
  className?: string;
}) {
  return (
    <span
      className={cn("tone grid shrink-0 place-items-center rounded-2xl p-1.5", tone, className)}
    >
      <PropImage name={prop ?? propForService(category)} className="size-full" />
    </span>
  );
}

/** A person: their photo, or their initial on their own colour. */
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
        "tone grid shrink-0 place-items-center rounded-full font-semibold",
        toneOf(name),
        className,
      )}
    >
      {name.trim().slice(0, 1).toUpperCase() || "?"}
    </span>
  );
}

/** An icon on a coloured square, to find a line in a list without reading it. */
export function IconTile({
  icon: Icon,
  tone,
  className = "size-11",
}: {
  icon: LucideIcon;
  tone: Tone;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn("tone grid shrink-0 place-items-center rounded-2xl", tone, className)}
    >
      <Icon className="size-[52%]" />
    </span>
  );
}
