import { useState, type ReactNode } from "react";

import { typeIconUrl } from "@/game/pokeapi/map";
import type { TypeBadgeType } from "./type-badge";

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
    />
  );
}
