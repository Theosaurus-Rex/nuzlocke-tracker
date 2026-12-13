import { ArrowDown, ArrowUp } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { Navigate, useParams } from "react-router";

import { FiltersPanel } from "@/components/filters-panel";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { SearchInput } from "@/components/search-input";
import { ScreenHeader } from "@/components/screen-header";
import { Typography } from "@/components/typography";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { boxLayout } from "@/domain/box-slots";
import type { Mon } from "@/domain/types";
import { useSpeciesMany } from "@/game/pokeapi/queries";
import { typesIn } from "@/game/pokeapi/resolve";
import type { MonFields } from "@/game/types";
import { useMons, useRoutes, useRunFields, useRunGame } from "@/storage/queries";

import { useEditMonDialog } from "../encounters/use-edit-mon-dialog";
import { BoxFilterFields } from "./box-filter-fields";
import { activeBoxFilterCount, filterMons, NO_BOX_FILTERS, type BoxFilters } from "./box-filter";
import { BoxGrid } from "./box-grid";
import {
  boxSortFields,
  searchMons,
  sortBoxedMons,
  type BoxSortField,
  type BoxSorting,
} from "./box-sort";
import { BoxRowList } from "./box-row-list";
import { BoxTable } from "./box-table";
import { useBoxView, type BoxView } from "./use-box-view";

export function boxedMons(mons: readonly Mon[]): Mon[] {
  const layout = boxLayout(mons);
  return mons
    .filter((mon) => mon.status === "box")
    .sort((a, b) => (layout.get(a.id) ?? 0) - (layout.get(b.id) ?? 0));
}

const VIEW_OPTIONS: readonly { view: BoxView; label: string }[] = [
  { view: "grid", label: "Grid" },
  { view: "list", label: "List" },
];

function ViewToggle({
  view,
  onChange,
}: {
  view: BoxView;
  onChange: (view: BoxView) => void;
}): ReactNode {
  return (
    <ToggleGroup variant="tab" aria-label="Box view" value={view} onValueChange={onChange}>
      {VIEW_OPTIONS.map((option) => (
        <ToggleGroupItem key={option.view} value={option.view}>
          {option.label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

const CAUGHT = "caught";

function SortControl({
  sorting,
  fields,
  onChange,
}: {
  sorting: BoxSorting | null;
  fields: MonFields;
  onChange: (sorting: BoxSorting | null) => void;
}): ReactNode {
  const sortFields = boxSortFields(fields);
  const sortItems = [
    { value: CAUGHT, label: "Sort: Caught" },
    ...sortFields.map(({ field, label }) => ({ value: field, label: `Sort: ${label}` })),
  ];
  return (
    <div className="flex items-center gap-2 md:hidden">
      <Select
        items={sortItems}
        value={sorting?.field ?? CAUGHT}
        onValueChange={(next) =>
          onChange(
            next === CAUGHT || next === null
              ? null
              : { field: next as BoxSortField, desc: sorting?.desc ?? false },
          )
        }
      >
        <SelectTrigger aria-label="Sort boxes" className="h-auto px-4 py-2 text-base font-medium">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={CAUGHT}>Caught</SelectItem>
          {sortFields.map((option) => (
            <SelectItem key={option.field} value={option.field}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Button
        type="button"
        variant="outline"
        size="icon-lg"
        aria-label={`Sort direction: ${sorting?.desc ? "descending" : "ascending"}`}
        disabled={sorting === null}
        onClick={() => sorting && onChange({ ...sorting, desc: !sorting.desc })}
      >
        {sorting?.desc ? (
          <ArrowDown aria-hidden="true" className="size-4" />
        ) : (
          <ArrowUp aria-hidden="true" className="size-4" />
        )}
      </Button>
    </div>
  );
}

export function BoxesScreen(): ReactNode {
  const { runId } = useParams<{ runId: string }>();
  const monsQuery = useMons(runId);
  const routesQuery = useRoutes(runId ?? "");
  const fields = useRunFields(runId ?? "");
  const [view, setView] = useBoxView();
  const [sorting, setSorting] = useState<BoxSorting | null>(null);
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState<BoxFilters>(NO_BOX_FILTERS);
  const generation = useRunGame(runId ?? "")?.generation;
  const boxed = boxedMons(monsQuery.data ?? []);
  const party = (monsQuery.data ?? []).filter((mon) => mon.status === "party");
  const speciesById = useSpeciesMany(boxed.map((mon) => mon.speciesId));
  const routeNames = useMemo(
    () => new Map((routesQuery.data ?? []).map((route) => [route.id, route.name])),
    [routesQuery.data],
  );
  const { openEditor, dialog } = useEditMonDialog(
    runId ?? "",
    monsQuery.data ?? [],
    routesQuery.data ?? [],
  );

  if (!runId) {
    return <Navigate to="/" replace />;
  }

  const typesOf = (mon: Mon) => {
    const species = speciesById.get(mon.speciesId);
    return species && generation !== undefined ? typesIn(species, generation) : undefined;
  };
  const visible = filterMons(searchMons(boxed, search), filters, typesOf);
  const filteredCount = activeBoxFilterCount(filters);

  return (
    <div>
      <ScreenHeader
        title="Boxes"
        actions={
          <div className="flex flex-wrap items-center gap-3">
            <ViewToggle view={view} onChange={setView} />
            {view === "list" && (
              <SortControl sorting={sorting} fields={fields} onChange={setSorting} />
            )}
          </div>
        }
      >
        {!monsQuery.isPending && (
          <Typography variant="body" tone="muted">
            {boxed.length} stored
            {visible.length < boxed.length && ` · ${visible.length} of ${boxed.length} shown`}
          </Typography>
        )}
      </ScreenHeader>
      {boxed.length > 0 && view === "list" && (
        <div className="border-b-[1.5px] border-border bg-background p-4">
          <div className="flex flex-wrap items-center justify-end gap-3">
            <FiltersPanel activeCount={filteredCount} onClear={() => setFilters(NO_BOX_FILTERS)}>
              <BoxFilterFields filters={filters} fields={fields} onChange={setFilters} />
            </FiltersPanel>
            <SearchInput
              id="box-search"
              label="Search name, species, item or ability"
              value={search}
              onChange={setSearch}
              className="w-full sm:w-80"
            />
          </div>
        </div>
      )}
      {!monsQuery.isPending && boxed.length === 0 && (
        <Typography variant="body" tone="muted" className="p-4">
          No one in your boxes yet
        </Typography>
      )}
      {boxed.length > 0 && view === "list" && visible.length === 0 && (
        <Typography variant="body" tone="muted" className="p-4">
          {search.trim() !== ""
            ? `No boxed mons match “${search.trim()}”`
            : "No boxed mons match the filters"}
        </Typography>
      )}
      {(boxed.length > 0 || party.length > 0) && view === "grid" && (
        <BoxGrid runId={runId} mons={boxed} party={party} onEdit={openEditor} />
      )}
      {visible.length > 0 && view === "list" && (
        <>
          <div className="hidden md:block">
            <BoxTable
              mons={visible}
              fields={fields}
              sorting={sorting}
              onSortingChange={setSorting}
              routeNames={routeNames}
              onEdit={openEditor}
            />
          </div>
          <div className="md:hidden">
            <BoxRowList
              mons={sortBoxedMons(visible, sorting)}
              fields={fields}
              onEdit={openEditor}
            />
          </div>
        </>
      )}
      {dialog}
    </div>
  );
}
