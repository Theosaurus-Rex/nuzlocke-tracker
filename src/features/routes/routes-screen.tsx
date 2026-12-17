import { useState, type FormEvent, type ReactNode } from "react";
import { GiftIcon } from "lucide-react";
import { Navigate, useParams } from "react-router";

import { FilterField, FiltersPanel } from "@/components/filters-panel";
import { SearchInput } from "@/components/search-input";
import { ScreenHeader } from "@/components/screen-header";
import { Typography } from "@/components/typography";
import { TypeFilterField } from "@/components/type-filter-field";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { DEFAULT_RULES } from "@/domain/rules";
import { blockedRouteIds, routeIdsOutOfTotals } from "@/game/route-only";
import { buildBonusRows, buildRouteRows, type RouteRow } from "@/domain/route-rows";
import type { Mon, Route } from "@/domain/types";
import { useSpeciesMany } from "@/game/pokeapi/queries";
import { typesIn } from "@/game/pokeapi/resolve";
import type { Type } from "@/game/types";
import { useAddCustomRoute, useDeleteCustomRoute } from "@/storage/mutations";
import {
  useEncounters,
  useMons,
  useRoutes,
  useRun,
  useRunFields,
  useRunGame,
} from "@/storage/queries";
import { cn } from "@/lib/utils";

import {
  DialogLoader,
  EditMonDialog,
  LogEncounterDialog,
  ResetEncounterDialog,
  RouteResultDialog,
} from "./lazy-dialogs";
import { BonusCatches } from "./bonus-catches";
import { COUNTER_CHIPS } from "./counter-chips";
import { RouteCardList } from "./route-card-list";
import {
  filterBonusRows,
  filterRouteRows,
  searchBonusRows,
  searchRouteRows,
  summariseRouteRows,
  type RouteFilterBucket,
} from "./route-presentation";
import { RouteStatusFilterField } from "./route-status-filter-field";
import { RouteTable } from "./route-table";

function RouteCounters({
  counters,
  activeFilters,
  onToggle,
}: {
  counters: ReturnType<typeof summariseRouteRows>;
  activeFilters: ReadonlySet<RouteFilterBucket>;
  onToggle: (bucket: RouteFilterBucket) => void;
}): ReactNode {
  const filterActive = activeFilters.size > 0;

  return (
    <ToggleGroup
      multiple
      variant="status"
      aria-label="Route counters"
      className="items-center justify-between gap-3 border-b-[1.5px] border-border bg-background px-4 py-3"
      value={[...activeFilters]}
      onValueChange={(next) => {
        const nextSet = new Set(next);
        for (const { bucket } of COUNTER_CHIPS) {
          if (nextSet.has(bucket) !== activeFilters.has(bucket)) onToggle(bucket);
        }
      }}
    >
      <div className="flex flex-wrap items-center gap-2">
        {COUNTER_CHIPS.map(({ bucket, status, label }) => (
          <ToggleGroupItem
            key={bucket}
            value={bucket}
            status={status}
            muted={filterActive && !activeFilters.has(bucket)}
          >
            <span>
              <Typography as="span" variant="number">
                {counters[bucket]}
              </Typography>{" "}
              {label}
            </span>
          </ToggleGroupItem>
        ))}
      </div>
      <Typography as="span" variant="number" tone="muted" className="text-sm">
        {counters.covered} / {counters.total}
      </Typography>
    </ToggleGroup>
  );
}

export function RoutesScreen(): ReactNode {
  const { runId } = useParams<{ runId: string }>();
  const runQuery = useRun(runId ?? "");
  const fields = useRunFields(runId ?? "");
  const game = useRunGame(runId ?? "");
  const generation = game?.generation;
  const routesQuery = useRoutes(runId ?? "");
  const encountersQuery = useEncounters(runId);
  const monsQuery = useMons(runId);
  const addRoute = useAddCustomRoute();
  const deleteRoute = useDeleteCustomRoute();

  const [name, setName] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [logRoute, setLogRoute] = useState<Route | null>(null);
  const [bonusMode, setBonusMode] = useState<"shiny-bonus" | "gift" | null>(null);
  const [editTarget, setEditTarget] = useState<{ route: Route; mon: Mon } | null>(null);
  const [resetTarget, setResetTarget] = useState<RouteRow | null>(null);
  const [viewTarget, setViewTarget] = useState<RouteRow | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [activeFilters, setActiveFilters] = useState<Set<RouteFilterBucket>>(new Set());
  const [search, setSearch] = useState("");
  const [types, setTypes] = useState<ReadonlySet<Type>>(new Set());
  const speciesById = useSpeciesMany((monsQuery.data ?? []).map((mon) => mon.speciesId));

  if (!runId) {
    return <Navigate to="/" replace />;
  }
  const activeRunId = runId;

  const trimmedName = name.trim();
  const nameIsInvalid = submitted && trimmedName.length === 0;

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setSubmitted(true);

    if (trimmedName.length === 0) {
      return;
    }

    addRoute.mutate(
      { runId: activeRunId, name: trimmedName, routes: routesQuery.data ?? [] },
      {
        onSuccess: () => {
          setName("");
          setSubmitted(false);
        },
      },
    );
  }

  function handleDelete(route: Route): void {
    deleteRoute.mutate({ route });
  }

  function handleEditMon(route: Route, mon: Mon): void {
    setEditTarget({ route, mon });
  }

  function toggleFilter(bucket: RouteFilterBucket): void {
    setActiveFilters((current) => {
      const next = new Set(current);
      if (next.has(bucket)) {
        next.delete(bucket);
      } else {
        next.add(bucket);
      }
      return next;
    });
  }

  const loading = routesQuery.isPending || encountersQuery.isPending || monsQuery.isPending;
  const routes = routesQuery.data ?? [];
  const encounters = encountersQuery.data ?? [];
  const mons = monsQuery.data ?? [];

  const rules = runQuery.data?.rules ?? DEFAULT_RULES;
  const blocked = blockedRouteIds(game, routes, rules);
  const outOfTotals = routeIdsOutOfTotals(game, routes, encounters, rules);
  const rows = buildRouteRows({ routes, encounters, mons }).map((row) =>
    blocked.has(row.route.id) ? { ...row, blocked: true } : row,
  );
  const typesOf = (mon: Mon) => {
    const species = speciesById.get(mon.speciesId);
    return species && generation !== undefined ? typesIn(species, generation) : undefined;
  };
  const visibleRows = searchRouteRows(
    filterRouteRows(rows, { buckets: activeFilters, types }, typesOf),
    search,
  );
  const bonusRows = searchBonusRows(
    filterBonusRows(buildBonusRows({ routes, mons }), types, typesOf),
    search,
  );
  const counters = summariseRouteRows(rows.filter((row) => !outOfTotals.has(row.route.id)));
  const trimmedSearch = search.trim();
  const giftClause = rules.giftClause === true;
  const shinyClause = runQuery.data?.rules.shinyClause === true && fields.shiny;

  return (
    <div>
      <ScreenHeader
        title="Encounter routes"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {shinyClause && (
              <Button
                type="button"
                variant="outline"
                size="header"
                aria-label="Add bonus shiny"
                onClick={() => setBonusMode("shiny-bonus")}
              >
                <span aria-hidden="true">✦</span>
                <span aria-hidden="true" className="sm:hidden">
                  Shiny
                </span>
                <span aria-hidden="true" className="hidden sm:inline">
                  Add bonus shiny
                </span>
              </Button>
            )}
            {giftClause && (
              <Button
                type="button"
                variant="outline"
                size="header"
                aria-label="Add gift"
                onClick={() => setBonusMode("gift")}
              >
                <GiftIcon aria-hidden="true" />
                <span aria-hidden="true" className="sm:hidden">
                  Gift
                </span>
                <span aria-hidden="true" className="hidden sm:inline">
                  Add gift
                </span>
              </Button>
            )}
            <Button
              type="button"
              variant="flag"
              size="header"
              aria-label="+ Add route"
              aria-expanded={addOpen}
              onClick={() => setAddOpen((open) => !open)}
            >
              <span className="sm:hidden">+ Route</span>
              <span className="hidden sm:inline">+ Add route</span>
            </Button>
          </div>
        }
      />

      {!loading && routes.length > 0 && (
        <div className="border-b-[1.5px] border-border bg-background p-4">
          <div className="flex flex-wrap items-center justify-end gap-3">
            <FiltersPanel
              activeCount={(activeFilters.size > 0 ? 1 : 0) + (types.size > 0 ? 1 : 0)}
              onClear={() => {
                setActiveFilters(new Set());
                setTypes(new Set());
              }}
            >
              <FilterField label="Status">
                <RouteStatusFilterField selected={activeFilters} onToggle={toggleFilter} />
              </FilterField>
              <FilterField label="Type">
                <TypeFilterField selected={types} onChange={setTypes} />
              </FilterField>
            </FiltersPanel>
            <SearchInput
              id="route-search"
              label="Search routes"
              value={search}
              onChange={setSearch}
              className="w-full sm:w-64"
            />
          </div>
        </div>
      )}

      {!loading && routes.length > 0 && (
        <RouteCounters counters={counters} activeFilters={activeFilters} onToggle={toggleFilter} />
      )}

      {addOpen && (
        <form
          className="flex flex-col gap-2 border-b-[1.5px] border-border bg-background p-4 sm:flex-row sm:items-start"
          onSubmit={handleSubmit}
          noValidate
        >
          <div className="flex-1">
            <label htmlFor="new-route-name" className="sr-only">
              Route name
            </label>
            <input
              id="new-route-name"
              type="text"
              value={name}
              onChange={(event) => setName(event.target.value)}
              aria-invalid={nameIsInvalid}
              aria-describedby={nameIsInvalid ? "new-route-name-error" : undefined}
              placeholder="Route name"
              className={cn("h-8 w-full border-[1.5px] border-border bg-background px-2.5 text-sm")}
            />
            {nameIsInvalid && (
              <Typography
                as="p"
                id="new-route-name-error"
                variant="body"
                tone="alert"
                className="mt-1"
              >
                Route name is required.
              </Typography>
            )}
          </div>
          <Button type="submit" disabled={addRoute.isPending}>
            {addRoute.isPending ? "Adding…" : "Add"}
          </Button>
        </form>
      )}

      {addRoute.isError && (
        <Typography as="p" role="alert" variant="body" tone="alert" className="mt-2 px-4">
          Could not add the route:{" "}
          {addRoute.error instanceof Error ? addRoute.error.message : "Unknown error"}. Nothing was
          saved.
        </Typography>
      )}

      {deleteRoute.isError && (
        <Typography as="p" role="alert" variant="body" tone="alert" className="mt-2 px-4">
          Could not remove the route:{" "}
          {deleteRoute.error instanceof Error ? deleteRoute.error.message : "Unknown error"}.
          Nothing was removed.
        </Typography>
      )}

      {loading ? (
        <Typography as="p" variant="body" tone="muted" className="p-4">
          Loading routes…
        </Typography>
      ) : routes.length === 0 ? (
        <Typography as="p" variant="body" tone="muted" className="p-4">
          No routes yet. Add one above to get started.
        </Typography>
      ) : visibleRows.length === 0 ? (
        <Typography as="p" variant="body" tone="muted" className="p-4">
          {trimmedSearch !== ""
            ? `No routes match "${trimmedSearch}".`
            : "No routes match the selected filters."}
        </Typography>
      ) : (
        <>
          <div className="hidden overflow-x-auto border-[1.5px] border-t-0 border-border md:block">
            <RouteTable
              rows={visibleRows}
              encounters={encounters}
              generation={generation}
              game={game}
              onDelete={handleDelete}
              deletePending={deleteRoute.isPending}
              onLogEncounter={setLogRoute}
              onEditMon={handleEditMon}
              onResetEncounter={setResetTarget}
              onViewRow={setViewTarget}
            />
          </div>
          <div className="md:hidden">
            <RouteCardList
              rows={visibleRows}
              encounters={encounters}
              generation={generation}
              game={game}
              onDelete={handleDelete}
              deletePending={deleteRoute.isPending}
              onLogEncounter={setLogRoute}
              onEditMon={handleEditMon}
              onResetEncounter={setResetTarget}
              onViewRow={setViewTarget}
            />
          </div>
        </>
      )}

      {!loading && (
        <BonusCatches rows={bonusRows} generation={generation} onEditMon={handleEditMon} />
      )}

      {logRoute && (
        <DialogLoader>
          <LogEncounterDialog
            open
            onOpenChange={(nextOpen) => {
              if (!nextOpen) {
                setLogRoute(null);
              }
            }}
            runId={activeRunId}
            route={logRoute}
            rules={runQuery.data?.rules ?? DEFAULT_RULES}
            mons={mons}
            existingEncounters={encounters}
          />
        </DialogLoader>
      )}

      {bonusMode !== null && (
        <DialogLoader>
          <LogEncounterDialog
            open
            mode={bonusMode}
            onOpenChange={(nextOpen) => {
              if (!nextOpen) {
                setBonusMode(null);
              }
            }}
            runId={activeRunId}
            routes={routes}
            rules={runQuery.data?.rules ?? DEFAULT_RULES}
            mons={mons}
            existingEncounters={encounters}
          />
        </DialogLoader>
      )}

      {editTarget && (
        <DialogLoader>
          <EditMonDialog
            open
            onOpenChange={(nextOpen) => {
              if (!nextOpen) {
                setEditTarget(null);
              }
            }}
            route={editTarget.route}
            mon={editTarget.mon}
            rules={runQuery.data?.rules ?? DEFAULT_RULES}
          />
        </DialogLoader>
      )}

      {viewTarget && (
        <DialogLoader>
          <RouteResultDialog
            row={viewTarget}
            onClose={() => setViewTarget(null)}
            onReset={(row) => {
              setViewTarget(null);
              setResetTarget(row);
            }}
          />
        </DialogLoader>
      )}

      {resetTarget && (
        <DialogLoader>
          <ResetEncounterDialog row={resetTarget} onClose={() => setResetTarget(null)} />
        </DialogLoader>
      )}
    </div>
  );
}
