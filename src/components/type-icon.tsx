import { useState, type ReactNode } from "react";

import { typeIconUrl } from "@/game/pokeapi/map";
import type { TypeBadgeType } from "./type-badge";

export const TYPE_GLYPH_FILTER = "type-glyph";

/** Mount once. Keeps the near-white glyph of a type icon, draws it in ink, and drops the rest. */
export function TypeGlyphFilter(): ReactNode {
  return (
    <svg width="0" height="0" aria-hidden="true" className="absolute">
      <filter id={TYPE_GLYPH_FILTER} colorInterpolationFilters="sRGB">
        <feColorMatrix
          type="matrix"
          values="0 0 0 0 0.0784  0 0 0 0 0.0784  0 0 0 0 0.0784  10 10 10 0 -28"
        />
      </filter>
    </svg>
  );
}

export function TypeIcon({ type }: { type: TypeBadgeType }): ReactNode {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return (
    <img
      src={typeIconUrl(type)}
      alt=""
      aria-hidden="true"
      loading="lazy"
      width={20}
      height={20}
      onError={() => setFailed(true)}
      className="block size-full rounded-full object-cover"
      style={{ filter: `url(#${TYPE_GLYPH_FILTER})` }}
    />
  );
}
