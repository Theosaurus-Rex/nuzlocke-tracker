import type { ReactNode } from "react";

import { TypeIcon } from "@/components/type-icon";
import { TYPE_FILL } from "@/components/type-badge";
import { Typography } from "@/components/typography";
import { useMove } from "@/game/pokeapi/queries";
import { moveDisplayName, moveStatsIn } from "@/game/pokeapi/resolve";
import { cn } from "@/lib/utils";

export interface MoveChipProps {
  name: string;
  generation: number | undefined;
}

export function MoveChip({ name, generation }: MoveChipProps): ReactNode {
  const move = useMove(name);
  const type =
    move.data && generation !== undefined ? moveStatsIn(move.data, generation).type : null;
  const known = type !== null && type !== "unknown" ? type : null;
  const fill = known !== null ? TYPE_FILL[known] : "bg-background";

  return (
    <span className="flex items-center gap-2">
      <span
        aria-hidden="true"
        className={cn(
          "size-5 shrink-0 overflow-hidden rounded-full border-[1.5px] border-border",
          fill,
        )}
      >
        {known !== null ? <TypeIcon type={known} /> : null}
      </span>
      <Typography as="span" variant="body">
        {moveDisplayName(name)}
      </Typography>
    </span>
  );
}
