import type { SVGProps } from "react";
import {
  CENTRAL_ICONS,
  type CentralIconName,
  type IconPart,
} from "./central-icons";

export type { CentralIconName };

type CentralIconProps = Omit<SVGProps<SVGSVGElement>, "name" | "children"> & {
  name: CentralIconName;
};

/**
 * One of the 35 Central Icons (round-outlined, radius 2, stroke 1.5) used by
 * the `/app` shell, recovered from chat.bio.xyz/chat (see central-icons.ts).
 *
 * Unit-local on purpose (not in the shared `components/icons.tsx`) so this
 * page can be built without touching the file the homepage icons live in.
 *
 * The source draws each glyph through an SVG <mask> (white shape on a black
 * rect, revealing a currentColor rect). Painting the shape directly in
 * currentColor is equivalent, and avoids duplicate mask ids: the source renders
 * the same id twice for the desktop + mobile "+" buttons, and when the first
 * copy sits in a `display:none` subtree the mask fails and the icon shows as a
 * flat grey square (seen on the live page at 390px).
 *
 * Size it with `h-4 w-4` etc., exactly as the source does — the 24px width and
 * height attributes are only the fallback.
 */
export function CentralIcon({ name, ...props }: CentralIconProps) {
  const parts: readonly IconPart[] = CENTRAL_ICONS[name];
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      {...props}
    >
      {parts.map((part, i) =>
        part.tag === "circle" ? (
          <circle key={i} {...part.attrs} />
        ) : (
          <path key={i} {...part.attrs} />
        ),
      )}
    </svg>
  );
}
