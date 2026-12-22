import type { ComponentType, SVGProps } from "react";

export type Weight = "regular" | "bold" | "fill" | "duotone";
export type IconProps = SVGProps<SVGSVGElement> & {
  /** `fill` for selected, `duotone` on a tile, `bold` when small. */
  weight?: Weight;
};
export type Icon = ComponentType<IconProps>;

/** Paths starting with "~" are the soft layer of a two-tone icon. */
export function icon(paths: Partial<Record<Weight, string[]>>): Icon {
  return function PhosphorIcon({ weight = "regular", ...props }) {
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width={24}
        height={24}
        viewBox="0 0 256 256"
        fill="currentColor"
        aria-hidden={props["aria-label"] ? undefined : true}
        {...props}
      >
        {(paths[weight] ?? paths.regular)?.map((d) =>
          d.startsWith("~") ? (
            <path key={d} d={d.slice(1)} opacity={0.2} />
          ) : (
            <path key={d} d={d} />
          ),
        )}
      </svg>
    );
  };
}
