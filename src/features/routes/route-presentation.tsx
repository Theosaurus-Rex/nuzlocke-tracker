import type { ReactNode } from "react";

import { SpeciesSprite } from "@/components/species-sprite";
import type { StatusChipStatus } from "@/components/status-chip";
import { Typography } from "@/components/typography";
import type { BonusRow, RouteRow, RouteRowStatus } from "@/domain/route-rows";
import type { MissReason, Mon } from "@/domain/types";
import { speciesDisplayName } from "@/game/pokeapi/resolve";
import type { Type } from "@/game/types";
import { genderSymbol } from "@/lib/gender";

export const STATUS_LABEL: Record<RouteRowStatus, string> = {
  "not-encountered": "not encountered",
  open: "open",
  caught: "caught",
  missed: "missed",
  skipped: "skipped",
  dead: "dead",
};

const MISS_REASON_LABEL: Record<MissReason, string> = {
  fainted: "Knocked out",
  fled: "Fled",
};

/** The species a row is about: the mon's current species if caught, else what was encountered. */
export function rowSpeciesId(row: RouteRow): string | null {
  return row.mon?.speciesId ?? row.encounter?.speciesId ?? null;
}

export function RowSprite({ row, size }: { row: RouteRow; size: number }): ReactNode {
  const faded = row.status === "missed" || row.status === "skipped" || row.status === "dead";
  return (
    <SpeciesSprite
      speciesId={rowSpeciesId(row)}
      shiny={row.mon?.shiny ?? false}
      gender={row.mon?.gender}
      size={size}
      variant="icon"
      className={faded ? "opacity-50" : undefined}
    />
  );
}

export function RowSpecies({
  row,
  emptyFallback = null,
}: {
  row: RouteRow;
  emptyFallback?: ReactNode;
}): ReactNode {
  if (row.mon !== null) {
    const gender = genderSymbol(row.mon.gender);
    return (
      <span>
        {row.mon.nickname !== null && (
          <Typography as="span" variant="body" tone="muted">
            &ldquo;{row.mon.nickname}&rdquo;{" "}
          </Typography>
        )}
        <span>{speciesDisplayName(row.mon.speciesId)}</span>
        {gender !== null && <span> {gender}</span>}
      </span>
    );
  }

  const missReason = row.status === "missed" ? row.encounter?.missReason : null;

  if (row.encounter?.speciesId != null) {
    return (
      <span>
        <span>{speciesDisplayName(row.encounter.speciesId)}</span>
        {missReason != null && (
          <Typography as="span" variant="body" tone="muted">
            {" "}
            &mdash; {MISS_REASON_LABEL[missReason].toLowerCase()}
          </Typography>
        )}
      </span>
    );
  }

  if (missReason != null) {
    return (
      <Typography as="span" variant="body" tone="muted">
        {MISS_REASON_LABEL[missReason]}
      </Typography>
    );
  }

  return emptyFallback;
}

export interface RouteRowChip {
  status: StatusChipStatus;
  label?: string;
}

/**
 * The one place `RouteRowStatus` becomes a chip, so `RouteTable` and `RouteCardList` cannot
 * drift. A `caught` row shows where the mon actually is, falling back to the generic word only
 * when hand-edited or partial data leaves the mon missing.
 */
export function chipForRouteRow(row: RouteRow): RouteRowChip {
  if (row.blocked === true) return { status: "clause", label: "No gifts" };
  switch (row.status) {
    case "not-encountered":
    case "open":
      return { status: "log" };
    case "missed":
      return { status: "missed" };
    case "dead":
      return { status: "fainted" };
    case "skipped":
      return { status: "clause", label: "skipped" };
    case "caught":
      if (row.mon === null) return { status: "caught" };
      return row.mon.status === "box" ? { status: "boxed" } : { status: "party" };
  }
}

/**
 * Whether a row's chip is also its log affordance. `open` shows the same "log" text as
 * `not-encountered` but stays a plain chip: an encounter already exists, so there is nothing for
 * a second log action to do.
 */
export function canLogEncounter(row: RouteRow): boolean {
  return row.status === "not-encountered" && row.blocked !== true;
}

export type RowTapAction =
  { kind: "edit"; mon: Mon } | { kind: "log" } | { kind: "view" } | { kind: "none" };

/** What tapping a route row does. */
export function rowTapAction(row: RouteRow): RowTapAction {
  if ((row.status === "caught" || row.status === "dead") && row.mon !== null) {
    return { kind: "edit", mon: row.mon };
  }
  if (canLogEncounter(row)) {
    return { kind: "log" };
  }
  if ((row.status === "missed" || row.status === "skipped") && row.encounter !== null) {
    return { kind: "view" };
  }
  return { kind: "none" };
}

export type RouteBucket = "caught" | "missed" | "fainted" | "pending" | "skipped";

export function routeBucket(row: RouteRow): RouteBucket {
  if (row.blocked === true) return "skipped";
  switch (row.status) {
    case "caught":
      return "caught";
    case "missed":
      return "missed";
    case "dead":
      return "fainted";
    case "skipped":
      return "skipped";
    case "not-encountered":
    case "open":
      return "pending";
  }
}

export interface RouteCounters {
  caught: number;
  missed: number;
  fainted: number;
  pending: number;
  skipped: number;
  covered: number;
  total: number;
}

/**
 * Tallies rows into five buckets plus the covered/total figure. Only `pending` rows are
 * uncovered, so `missed` and `skipped` both count toward `covered`.
 */
export function summariseRouteRows(rows: readonly RouteRow[]): RouteCounters {
  let caught = 0;
  let missed = 0;
  let fainted = 0;
  let pending = 0;
  let skipped = 0;

  for (const row of rows) {
    const bucket = routeBucket(row);
    if (bucket === "caught") caught += 1;
    else if (bucket === "missed") missed += 1;
    else if (bucket === "fainted") fainted += 1;
    else if (bucket === "pending") pending += 1;
    else skipped += 1;
  }

  return {
    caught,
    missed,
    fainted,
    pending,
    skipped,
    covered: rows.length - pending,
    total: rows.length,
  };
}

export type RouteFilterBucket = RouteBucket;

export const ROUTE_FILTER_BUCKETS: readonly RouteFilterBucket[] = [
  "caught",
  "missed",
  "fainted",
  "pending",
  "skipped",
];

/**
 * Empty `buckets` shows every row. Once a bucket is on, only rows in a selected bucket show.
 * Selected `types` keep only rows whose mon has one of them.
 */
export function filterRouteRows(
  rows: readonly RouteRow[],
  { buckets, types }: { buckets: ReadonlySet<RouteFilterBucket>; types: ReadonlySet<Type> },
  typesOf: (mon: Mon) => readonly Type[] | undefined,
): RouteRow[] {
  return rows.filter((row) => {
    if (buckets.size > 0 && !buckets.has(routeBucket(row))) return false;
    if (types.size === 0) return true;
    const monTypes = row.mon ? typesOf(row.mon) : undefined;
    return monTypes?.some((type) => types.has(type)) === true;
  });
}

/**
 * Case-insensitive, matches anywhere in the route name. An empty or whitespace-only search
 * matches every row, so it composes with `filterRouteRows` without a special "no search" case.
 */
export function searchRouteRows(rows: readonly RouteRow[], search: string): RouteRow[] {
  const query = search.trim().toLowerCase();
  if (query === "") return [...rows];

  return rows.filter((row) => row.route.name.toLowerCase().includes(query));
}

export function filterBonusRows(
  rows: readonly BonusRow[],
  types: ReadonlySet<Type>,
  typesOf: (mon: Mon) => readonly Type[] | undefined,
): BonusRow[] {
  if (types.size === 0) return [...rows];
  return rows.filter((row) => typesOf(row.mon)?.some((type) => types.has(type)) === true);
}

export function searchBonusRows(rows: readonly BonusRow[], search: string): BonusRow[] {
  const query = search.trim().toLowerCase();
  if (query === "") return [...rows];

  return rows.filter((row) => row.route.name.toLowerCase().includes(query));
}

export function chipForBonusMon(mon: Mon): RouteRowChip {
  if (mon.status === "dead") return { status: "fainted" };
  return mon.status === "box" ? { status: "boxed" } : { status: "party" };
}
