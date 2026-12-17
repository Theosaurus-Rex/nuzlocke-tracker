import { Pressable } from "@/components/pressable";
import { createColumnHelper, tableFeatures, useTable } from "@tanstack/react-table";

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
} from "./route-presentation";
import { RouteOnlyChip } from "./route-only-chip";
import { RowEndAction } from "./row-end-action";

function StatusCell({ row, onLogEncounter }: { row: RouteRow; onLogEncounter: () => void }) {
  const chip = chipForRouteRow(row);

  if (canLogEncounter(row)) {
    return (
      <StatusChip
        status={chip.status}
        aria-label="Log encounter"
        onClick={(event) => {
          event.stopPropagation();
          onLogEncounter();
        }}
      >
        {chip.label}
      </StatusChip>
    );
  }

  return <StatusChip status={chip.status}>{chip.label}</StatusChip>;
}

function EncounterCell({ row }: { row: RouteRow }) {
  if (row.blocked === true) {
    return (
      <Typography as="span" variant="body" tone="muted">
        gifts are banned
      </Typography>
    );
  }

  if (row.encounter === null) {
    return (
      <Typography as="span" variant="body" tone="muted">
        not encountered yet
      </Typography>
    );
  }

  return (
    <span className="flex items-center gap-3">
      {rowSpeciesId(row) !== null && <RowSprite row={row} size={40} />}
      <RowSpecies
        row={row}
        emptyFallback={
          <Typography as="span" variant="body" tone="muted">
            &mdash;
          </Typography>
        }
      />
    </span>
  );
}

function TypeCell({ row, generation }: { row: RouteRow; generation: number | undefined }) {
  return <SpeciesTypeBadge speciesId={rowSpeciesId(row)} generation={generation} />;
}

const FEATURES = tableFeatures({});
const columnHelper = createColumnHelper<typeof FEATURES, RouteRow>();

export interface RouteTableProps {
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

export function RouteTable({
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
}: RouteTableProps) {
  function handleRowTap(routeRow: RouteRow): void {
    const action = rowTapAction(routeRow);
    if (action.kind === "edit") onEditMon(routeRow.route, action.mon);
    else if (action.kind === "log") onLogEncounter(routeRow.route);
    else if (action.kind === "view") onViewRow(routeRow);
  }

  const columns = [
    columnHelper.display({
      id: "route",
      header: "Route",
      cell: ({ row }) => {
        const routeRow = row.original;
        const action = rowTapAction(routeRow);
        const nameTone = routeRow.status === "missed" ? "muted" : undefined;
        const nameClassName = cn(
          "font-medium",
          routeRow.status === "missed" && "text-muted-foreground",
        );

        return (
          <div className="min-w-0 truncate">
            {action.kind === "none" ? (
              <Typography as="span" variant="strong" tone={nameTone}>
                {routeRow.route.name}
              </Typography>
            ) : (
              <Pressable
                aria-label={
                  action.kind === "log"
                    ? `Log ${routeRow.route.name}`
                    : `Open ${routeRow.route.name}`
                }
                onClick={(event) => {
                  event.stopPropagation();
                  handleRowTap(routeRow);
                }}
                className={cn(nameClassName, "bg-transparent p-0 text-left")}
              >
                {routeRow.route.name}
              </Pressable>
            )}
            {routeRow.route.isCustom && (
              <span className={cn(CHIP_SHAPE, "text-muted-foreground ml-2")}>Custom</span>
            )}
            <RouteOnlyChip game={game} route={routeRow.route} className="ml-2" />
          </div>
        );
      },
    }),
    columnHelper.display({
      id: "encounter",
      header: "Encounter",
      cell: ({ row }) => <EncounterCell row={row.original} />,
    }),
    columnHelper.display({
      id: "type",
      header: "Type",
      cell: ({ row }) => <TypeCell row={row.original} generation={generation} />,
    }),
    columnHelper.display({
      id: "level",
      header: "Lvl",
      cell: ({ row }) => {
        const routeRow = row.original;
        const level = routeRow.mon?.level ?? routeRow.encounter?.level ?? null;
        return (
          <Typography as="span" variant="number" className="text-base">
            {level ?? "—"}
          </Typography>
        );
      },
    }),
    columnHelper.display({
      id: "status",
      header: "Status",
      cell: ({ row }) => (
        <StatusCell row={row.original} onLogEncounter={() => onLogEncounter(row.original.route)} />
      ),
    }),
    columnHelper.display({
      id: "actions",
      header: () => <span className="sr-only">Actions</span>,
      cell: ({ row }) => {
        const routeRow = row.original;
        const removable = canDeleteRoute(routeRow.route, encounters);

        return (
          <RowEndAction
            row={routeRow}
            removable={removable}
            deletePending={deletePending}
            onReset={onResetEncounter}
            onDelete={onDelete}
          />
        );
      },
    }),
  ];

  const table = useTable({
    features: FEATURES,
    columns,
    data: rows,
    getRowId: (row) => row.route.id,
  });

  return (
    <table className="w-full border-collapse bg-background text-left text-sm">
      <thead>
        {table.getHeaderGroups().map((headerGroup) => (
          <tr key={headerGroup.id} className="border-y-[1.5px] border-border bg-muted">
            {headerGroup.headers.map((header) => (
              <th
                key={header.id}
                className={cn("px-3 py-2", header.column.id === "actions" && "w-px text-right")}
              >
                {header.isPlaceholder ? null : (
                  <Typography as="span" variant="eyebrow" tone="ink">
                    <table.FlexRender header={header} />
                  </Typography>
                )}
              </th>
            ))}
          </tr>
        ))}
      </thead>
      <tbody>
        {table.getRowModel().rows.map((row) => {
          const tappable = rowTapAction(row.original).kind !== "none";

          return (
            <tr
              key={row.id}
              onClick={tappable ? () => handleRowTap(row.original) : undefined}
              className={cn(
                "border-b border-muted last:border-b-0",
                canLogEncounter(row.original) && "bg-flag-tint",
                row.original.blocked === true && "opacity-50",
                tappable && "cursor-pointer",
              )}
            >
              {row.getAllCells().map((cell) => (
                <td
                  key={cell.id}
                  className={cn("px-3 py-2", cell.column.id === "actions" && "w-px text-right")}
                >
                  <table.FlexRender cell={cell} />
                </td>
              ))}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
