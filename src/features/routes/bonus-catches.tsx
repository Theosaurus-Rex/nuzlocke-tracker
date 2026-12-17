import type { ReactNode } from "react";

import { Pressable } from "@/components/pressable";
import { SpeciesTypeBadge } from "@/components/species-type-badge";
import { StatusChip } from "@/components/status-chip";
import { Typography } from "@/components/typography";
import type { BonusRow, RouteRow } from "@/domain/route-rows";
import type { Mon, Route } from "@/domain/types";
import { speciesDisplayName } from "@/game/pokeapi/resolve";

import { chipForBonusMon, RowSpecies, RowSprite } from "./route-presentation";

const KIND_LABEL = { shiny: "Shiny", gift: "Gift" } as const;

function asRouteRow({ route, mon }: BonusRow): RouteRow {
  return { route, encounter: null, mon, status: "caught" };
}

function KindChip({ row }: { row: BonusRow }): ReactNode {
  return (
    <StatusChip status="clause">
      {row.kind === "shiny" ? "✦ " : ""}
      {KIND_LABEL[row.kind]}
    </StatusChip>
  );
}

function openLabel(row: BonusRow): string {
  return `Open bonus ${row.mon.nickname ?? speciesDisplayName(row.mon.speciesId)}`;
}

export interface BonusCatchesProps {
  rows: readonly BonusRow[];
  generation: number | undefined;
  onEditMon: (route: Route, mon: Mon) => void;
}

export function BonusCatches({ rows, generation, onEditMon }: BonusCatchesProps): ReactNode {
  if (rows.length === 0) return null;

  return (
    <section aria-labelledby="bonus-catches-heading" className="mt-6">
      <Typography
        as="h2"
        id="bonus-catches-heading"
        variant="eyebrow"
        className="border-y-[1.5px] border-border bg-muted px-3 py-2"
      >
        Bonus catches
      </Typography>
      <div className="hidden border-[1.5px] border-t-0 border-border md:block">
        <table className="w-full border-collapse bg-background text-left text-sm">
          <caption className="sr-only">Bonus catches</caption>
          <tbody>
            {rows.map((row) => (
              <tr
                key={row.mon.id}
                onClick={() => onEditMon(row.route, row.mon)}
                className="cursor-pointer border-b border-muted last:border-b-0"
              >
                <td className="min-w-0 px-3 py-2">
                  <Pressable
                    aria-label={openLabel(row)}
                    onClick={(event) => {
                      event.stopPropagation();
                      onEditMon(row.route, row.mon);
                    }}
                    className="bg-transparent p-0 text-left font-medium"
                  >
                    {row.route.name}
                  </Pressable>
                </td>
                <td className="px-3 py-2">
                  <span className="flex items-center gap-3">
                    <RowSprite row={asRouteRow(row)} size={40} />
                    <RowSpecies row={asRouteRow(row)} />
                  </span>
                </td>
                <td className="px-3 py-2">
                  <SpeciesTypeBadge speciesId={row.mon.speciesId} generation={generation} />
                </td>
                <td className="px-3 py-2">
                  <Typography as="span" variant="number" className="text-base">
                    {row.mon.level}
                  </Typography>
                </td>
                <td className="px-3 py-2">
                  <KindChip row={row} />
                </td>
                <td className="px-3 py-2">
                  <StatusChip {...chipForBonusMon(row.mon)} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div
        role="group"
        aria-label="Bonus catches"
        className="flex flex-col border-[1.5px] border-t-0 border-border bg-card md:hidden"
      >
        {rows.map((row) => (
          <div
            key={row.mon.id}
            onClick={() => onEditMon(row.route, row.mon)}
            className="flex cursor-pointer items-center justify-between gap-3 border-b border-muted p-3 last:border-b-0"
          >
            <RowSprite row={asRouteRow(row)} size={40} />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <SpeciesTypeBadge speciesId={row.mon.speciesId} generation={generation} />
                <KindChip row={row} />
                <StatusChip {...chipForBonusMon(row.mon)} />
              </div>
              <div className="mt-1 min-w-0 break-words">
                <Pressable
                  aria-label={openLabel(row)}
                  onClick={(event) => {
                    event.stopPropagation();
                    onEditMon(row.route, row.mon);
                  }}
                  className="bg-transparent p-0 text-left font-bold"
                >
                  {row.route.name}
                </Pressable>
              </div>
              <Typography as="p" variant="body" tone="muted">
                <RowSpecies row={asRouteRow(row)} /> &middot;{" "}
                <Typography as="span" variant="number">
                  L{row.mon.level}
                </Typography>
              </Typography>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
