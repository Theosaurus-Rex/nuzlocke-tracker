import { Pressable } from "@/components/pressable";
import type { ReactNode } from "react";

import { CHIP_SHAPE } from "@/components/chip";
import { SpeciesTypeBadge } from "@/components/species-type-badge";
import { StatusChip } from "@/components/status-chip";
import { Typography } from "@/components/typography";
import { canDeleteRoute } from "@/domain/routes";
import type { RouteRow } from "@/domain/route-rows";
import type { Encounter, Mon, Route } from "@/domain/types";
import type { GameData } from "@/game/types";
import { cn } from "@/lib/utils";

import {
  canLogEncounter,
  chipForRouteRow,
  rowSpeciesId,
  rowTapAction,
  RowSpecies,
  RowSprite,
  STATUS_LABEL,
} from "./route-presentation";
import { RouteOnlyChip } from "./route-only-chip";
import { RowEndAction } from "./row-end-action";

function RouteCardSubtitle({ row }: { row: RouteRow }): ReactNode {
  if (row.blocked === true) {
    return (
      <Typography as="p" variant="body" tone="muted">
        gifts are banned
      </Typography>
    );
  }

  if (row.encounter === null) {
    return (
      <Typography as="p" variant="body" tone="muted">
        tap to log encounter
      </Typography>
    );
  }

  if (row.status === "missed") {
    return (
      <Typography as="p" variant="body" tone="muted">
        <RowSpecies row={row} emptyFallback={<span>&mdash;</span>} />
      </Typography>
    );
  }

  // A dead mon's info (nickname, species, gender, level) is still known, so it renders the same
  // as a living catch. The graveyard chip, not this line, is what says it died.
  if ((row.status === "caught" || row.status === "dead") && row.mon !== null) {
    return (
      <Typography as="p" variant="body" tone="muted">
        <RowSpecies row={row} /> &middot;{" "}
        <Typography as="span" variant="number">
          L{row.mon.level}
        </Typography>
      </Typography>
    );
  }

  return (
    <Typography as="p" variant="body" tone="muted">
      {STATUS_LABEL[row.status]}
    </Typography>
  );
}

function RouteCardBadges({
  row,
  generation,
  game,
  onLog,
}: {
  row: RouteRow;
  generation: number | undefined;
  game: GameData | undefined;
  onLog: () => void;
}): ReactNode {
  const chip = chipForRouteRow(row);

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <SpeciesTypeBadge speciesId={rowSpeciesId(row)} generation={generation} />
      {canLogEncounter(row) ? (
        <StatusChip
          status={chip.status}
          aria-label="Log encounter"
          onClick={(event) => {
            event.stopPropagation();
            onLog();
          }}
        >
          {chip.label}
        </StatusChip>
      ) : (
        <StatusChip status={chip.status}>{chip.label}</StatusChip>
      )}
      {row.route.isCustom && (
        <span className={cn(CHIP_SHAPE, "text-muted-foreground")}>Custom</span>
      )}
      <RouteOnlyChip game={game} route={row.route} />
    </div>
  );
}

export interface RouteCardListProps {
  rows: RouteRow[];
  encounters: readonly Encounter[];
  generation: number | undefined;
  game?: GameData;
  onDelete: (route: Route) => void;
  deletePending: boolean;
  onLogEncounter: (route: Route) => void;
  onEditMon: (route: Route, mon: Mon) => void;
  onResetEncounter: (row: RouteRow) => void;
  onViewRow: (row: RouteRow) => void;
}

export function RouteCardList({
  rows,
  encounters,
  generation,
  game,
  onDelete,
  deletePending,
  onLogEncounter,
  onEditMon,
  onResetEncounter,
  onViewRow,
}: RouteCardListProps): ReactNode {
  return (
    <ul className="m-0 flex list-none flex-col border-[1.5px] border-border bg-card p-0">
      {rows.map((row) => {
        const removable = canDeleteRoute(row.route, encounters);
        const action = rowTapAction(row);
        const tappable = action.kind !== "none";
        const nameTone = row.status === "missed" ? "muted" : undefined;
        const nameClassName = cn("font-bold", row.status === "missed" && "text-muted-foreground");

        function handleRowTap(): void {
          if (action.kind === "edit") onEditMon(row.route, action.mon);
          else if (action.kind === "log") onLogEncounter(row.route);
          else if (action.kind === "view") onViewRow(row);
        }

        return (
          <li
            key={row.route.id}
            onClick={tappable ? handleRowTap : undefined}
            className={cn(
              "flex items-center justify-between gap-3 border-b border-muted p-3 last:border-b-0",
              canLogEncounter(row) && "bg-flag-tint",
              row.blocked === true && "opacity-50",
              tappable && "cursor-pointer",
            )}
          >
            <RowSprite row={row} size={40} />
            <div className="min-w-0 flex-1">
              <RouteCardBadges
                row={row}
                generation={generation}
                game={game}
                onLog={() => onLogEncounter(row.route)}
              />
              <div className="mt-1 min-w-0 break-words">
                {action.kind === "none" ? (
                  <Typography as="span" variant="title" tone={nameTone}>
                    {row.route.name}
                  </Typography>
                ) : (
                  <Pressable
                    aria-label={
                      action.kind === "log" ? `Log ${row.route.name}` : `Open ${row.route.name}`
                    }
                    onClick={(event) => {
                      event.stopPropagation();
                      handleRowTap();
                    }}
                    className={cn(nameClassName, "bg-transparent p-0 text-left")}
                  >
                    {row.route.name}
                  </Pressable>
                )}
              </div>
              <RouteCardSubtitle row={row} />
            </div>
            <RowEndAction
              row={row}
              removable={removable}
              deletePending={deletePending}
              onReset={onResetEncounter}
              onDelete={onDelete}
              className="shrink-0"
            />
          </li>
        );
      })}
    </ul>
  );
}
