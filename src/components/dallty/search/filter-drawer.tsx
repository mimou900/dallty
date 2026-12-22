import { useEffect, useState, type ReactNode } from "react";
import {
  Accessibility,
  Baby,
  Car,
  Check,
  Coffee,
  Coins,
  Hotel,
  House,
  MapPin,
  PawPrint,
  Sparkles,
  Star,
  Tag,
  Wifi,
  type LucideIcon,
} from "lucide-react";

import { PropImage } from "@/components/dallty/prop-image";
import { IconTile, toneAt } from "@/components/dallty/tone";
import { Button } from "@/components/ui/button";
import { ResponsiveSheet } from "@/components/ui/responsive-sheet";
import { useTranslation } from "@/lib/i18n/hooks";
import type { NamespaceKeyMap } from "@/lib/i18n/keys.gen";
import { cn } from "@/lib/utils";

export type SortKey = "best-match" | "nearest" | "top-rated";
export type PriceTier = "" | "$" | "$$" | "$$$";
export type GenderFilter = "all" | "women" | "men";

export type FilterState = {
  sort: SortKey;
  price: PriceTier;
  gender: GenderFilter;
  amenities: string[];
  offers: boolean;
  shopType: string;
};

export const EMPTY_FILTERS: FilterState = {
  sort: "best-match",
  price: "",
  gender: "all",
  amenities: [],
  offers: false,
  shopType: "",
};

/** Excludes `women_only`/`men_only` — those two values power the separate
 *  "Type de prestation" group above, not the amenities list (Search
 *  redesign §8's gender-restriction reality check: they're two of the same
 *  free-text `amenities` array, not a distinct column, so they're the same
 *  underlying filter split into two UI groups). "Group bookings" has no
 *  real backend field anywhere in the schema (confirmed during planning) —
 *  deliberately not offered as a checkbox here rather than shipping a
 *  control that can never do anything. */
const AMENITY_KEYS = [
  "wifi",
  "parking",
  "coffee",
  "wheelchair",
  "pet_friendly",
  "home_service",
  "hotel_service",
  "kids",
] as const;

const AMENITY_LABEL_KEY: Record<(typeof AMENITY_KEYS)[number], NamespaceKeyMap["marketplace"]> = {
  wifi: "amenity_wifi",
  parking: "amenity_parking",
  coffee: "amenity_coffee",
  wheelchair: "amenity_wheelchair",
  pet_friendly: "amenity_pet_friendly",
  home_service: "amenity_home_service",
  hotel_service: "amenity_hotel_service",
  kids: "amenity_kids",
};

const AMENITY_ICON: Record<(typeof AMENITY_KEYS)[number], LucideIcon> = {
  wifi: Wifi,
  parking: Car,
  coffee: Coffee,
  wheelchair: Accessibility,
  pet_friendly: PawPrint,
  home_service: House,
  hotel_service: Hotel,
  kids: Baby,
};

/** A square to tap: a picture or an icon, and a word. Tap again to undo. */
function Tile({
  active,
  onClick,
  picture,
  children,
}: {
  active: boolean;
  onClick: () => void;
  picture: ReactNode;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "press relative flex min-h-26 flex-col items-center justify-center gap-2 rounded-2xl border-2 p-2 text-center text-sm font-semibold leading-tight",
        active ? "border-primary bg-primary-surface" : "bg-card hover:border-primary/50",
      )}
    >
      {picture}
      <span className="text-balance">{children}</span>
      {active && (
        <span className="absolute end-1.5 top-1.5 grid size-5 place-items-center rounded-full bg-primary text-primary-foreground">
          <Check aria-hidden className="size-3.5" strokeWidth={3} />
        </span>
      )}
    </button>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-3 font-sans text-lg font-semibold">{title}</h3>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">{children}</div>
    </section>
  );
}

function FilterBody({
  draft,
  setDraft,
}: {
  draft: FilterState;
  setDraft: (f: FilterState) => void;
}) {
  const { t } = useTranslation("marketplace");
  const set = (patch: Partial<FilterState>) => setDraft({ ...draft, ...patch });
  const icon = (i: LucideIcon, tone: number) => <IconTile icon={i} tone={toneAt(tone)} />;

  return (
    <div className="space-y-7 pb-4">
      <button
        type="button"
        role="switch"
        aria-checked={draft.offers}
        onClick={() => set({ offers: !draft.offers })}
        className={cn(
          "press flex min-h-18 w-full items-center gap-3 rounded-2xl border-2 p-3 text-start text-lg font-semibold",
          draft.offers ? "border-primary bg-primary-surface" : "border-transparent bg-pink-soft",
        )}
      >
        <IconTile icon={Tag} tone="tone-pink" />
        <span className="flex-1">{t("filter_has_offers")}</span>
        <span
          aria-hidden
          className={cn(
            "flex h-8 w-14 shrink-0 items-center rounded-full p-1",
            draft.offers ? "justify-end bg-primary" : "bg-muted-foreground/40",
          )}
        >
          <span className="size-6 rounded-full bg-white" />
        </span>
      </button>

      <Group title={t("filter_sort_label")}>
        {(
          [
            ["best-match", "sort_best_match", Sparkles, 3],
            ["nearest", "sort_nearest", MapPin, 1],
            ["top-rated", "sort_top_rated", Star, 7],
          ] as const
        ).map(([value, label, i, tone]) => (
          <Tile
            key={value}
            active={draft.sort === value}
            onClick={() => set({ sort: value })}
            picture={icon(i, tone)}
          >
            {t(label)}
          </Tile>
        ))}
      </Group>

      <Group title={t("filter_price_label")}>
        {(
          [
            ["$", "price_low", 1],
            ["$$", "price_mid", 2],
            ["$$$", "price_high", 3],
          ] as const
        ).map(([tier, label, coins]) => (
          <Tile
            key={tier}
            active={draft.price === tier}
            onClick={() => set({ price: draft.price === tier ? "" : tier })}
            picture={
              <span aria-hidden className="flex h-11 items-center -space-x-2">
                {Array.from({ length: coins }, (_, i) => (
                  <Coins key={i} className="size-8 rounded-full bg-gold/25 p-1.5" />
                ))}
              </span>
            }
          >
            {t(label)}
          </Tile>
        ))}
      </Group>

      <Group title={t("filter_gender_label")}>
        <Tile
          active={draft.gender === "women"}
          onClick={() => set({ gender: draft.gender === "women" ? "all" : "women" })}
          picture={<PropImage name="celebrate" className="size-14" />}
        >
          {t("filter_gender_women")}
        </Tile>
        <Tile
          active={draft.gender === "men"}
          onClick={() => set({ gender: draft.gender === "men" ? "all" : "men" })}
          picture={<PropImage name="barber" className="size-14" />}
        >
          {t("filter_gender_men")}
        </Tile>
      </Group>

      <Group title={t("filter_amenities_label")}>
        {AMENITY_KEYS.map((key, i) => (
          <Tile
            key={key}
            active={draft.amenities.includes(key)}
            onClick={() =>
              set({
                amenities: draft.amenities.includes(key)
                  ? draft.amenities.filter((a) => a !== key)
                  : [...draft.amenities, key],
              })
            }
            picture={icon(AMENITY_ICON[key], i)}
          >
            {t(AMENITY_LABEL_KEY[key])}
          </Tile>
        ))}
      </Group>
    </div>
  );
}

/** Filters. A draft until Apply, so nothing jumps while choosing. */
export function FilterDrawer({
  open,
  initial,
  onClose,
  onApply,
}: {
  open: boolean;
  initial: FilterState;
  onClose: () => void;
  onApply: (filters: FilterState) => void;
}) {
  const [draft, setDraft] = useState(initial);
  const { t } = useTranslation("marketplace");

  useEffect(() => {
    if (open) setDraft(initial);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const activeCount =
    (draft.sort !== "best-match" ? 1 : 0) +
    (draft.price ? 1 : 0) +
    (draft.shopType ? 1 : 0) +
    (draft.gender !== "all" ? 1 : 0) +
    draft.amenities.length +
    (draft.offers ? 1 : 0);

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={(next) => !next && onClose()}
      title={t("filters_title")}
      className="max-w-xl"
      footer={
        <div className="flex gap-3">
          <Button variant="ghost" size="lg" onClick={() => setDraft(EMPTY_FILTERS)}>
            {t("filter_clear_all")}
          </Button>
          <Button variant="lime" size="lg" className="flex-1" onClick={() => onApply(draft)}>
            {t("filter_apply")}
            {activeCount > 0 ? ` (${activeCount})` : ""}
          </Button>
        </div>
      }
    >
      <FilterBody draft={draft} setDraft={setDraft} />
    </ResponsiveSheet>
  );
}
