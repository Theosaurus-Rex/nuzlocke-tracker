/**
 * Each card fetches its own run's rows via `useEncounters`/`useMons` rather than a shared
 * aggregate query: `invalidateRun` only invalidates the keys it enumerates, so an aggregate key
 * would silently go stale after a write.
 */

import { useState, type ChangeEvent, type ReactNode } from "react";
import { Link, Navigate } from "react-router";

import { ScreenHeader } from "@/components/screen-header";
import { StatusChip } from "@/components/status-chip";
import { Surface } from "@/components/surface";
import { Typography } from "@/components/typography";
import { Button, buttonVariants } from "@/components/ui/button";
import { summariseRun } from "@/domain/derive";
import { badgeCount } from "@/domain/fight-list";
import type { Encounter, Mon, Run, RunOutcome, RunStatus } from "@/domain/types";
import { GAMES } from "@/game/registry";
import { cn } from "@/lib/utils";
import { useDeleteRun } from "@/storage/mutations";
import { useEncounters, useFights, useMons, useRoutes, useRuns } from "@/storage/queries";

import { FinishRunDialog } from "./finish-run-dialog";

const STAT_LABELS = [
  { key: "party", label: "Party" },
  { key: "boxed", label: "Boxed" },
  { key: "dead", label: "Dead" },
] as const;

const TABS: readonly { status: RunStatus; label: string }[] = [
  { status: "active", label: "Active" },
  { status: "finished", label: "Finished" },
];

function runSubtitle(run: Run, fightName: string | null, badges: number | null): string {
  const parts: string[] = [GAMES[run.game].title];
  if (run.rules.randomiser.enabled) {
    parts.push("randomised");
  }
  if (run.outcome === "won") {
    parts.push("champion");
  }
  if (run.outcome === "lost" && fightName !== null) {
    parts.push(`wiped at ${fightName}`);
  }
  if (badges !== null) {
    parts.push(`${String(badges)} ${badges === 1 ? "badge" : "badges"}`);
  }
  return parts.join(" · ");
}

function DeleteConfirm({
  run,
  encounters,
  mons,
  deathCount,
  onCancel,
}: {
  run: Run;
  encounters: readonly Encounter[];
  mons: readonly Mon[];
  /** `summariseRun`'s dead count, computed once by the parent and passed down, not re-derived. */
  deathCount: number;
  onCancel: () => void;
}): ReactNode {
  const deleteRun = useDeleteRun();

  return (
    <Surface tone="alert" className="space-y-2 p-3">
      <Typography variant="strong" tone="alert">
        Permanently delete {run.name}? This removes {encounters.length}{" "}
        {encounters.length === 1 ? "encounter" : "encounters"}, {mons.length} Pokémon and{" "}
        {deathCount} {deathCount === 1 ? "death" : "deaths"}. This cannot be undone.
      </Typography>
      <Typography variant="body">
        <Link to="/settings" className="underline">
          Export a backup
        </Link>{" "}
        first if you haven&rsquo;t recently.
      </Typography>

      {deleteRun.isError && (
        <Typography role="alert" variant="body" tone="alert">
          Delete failed:{" "}
          {deleteRun.error instanceof Error ? deleteRun.error.message : "Unknown error"}. Nothing
          was removed.
        </Typography>
      )}

      <div className="flex gap-2">
        <Button
          size="sm"
          variant="destructive"
          disabled={deleteRun.isPending}
          onClick={() => deleteRun.mutate(run.id)}
        >
          {deleteRun.isPending ? "Deleting…" : "Delete permanently"}
        </Button>
        <Button size="sm" variant="ghost" disabled={deleteRun.isPending} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </Surface>
  );
}

function RunCard({ run }: { run: Run }): ReactNode {
  const encountersQuery = useEncounters(run.id);
  const monsQuery = useMons(run.id);
  // A third per-card query, for the same reason as the other two: the run's own route count is
  // the only honest denominator, since a run can add custom routes beyond the seeded set.
  const routesQuery = useRoutes(run.id);
  const fightsQuery = useFights(run.id);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [finishing, setFinishing] = useState<RunOutcome | null>(null);

  const loading = encountersQuery.isPending || monsQuery.isPending || routesQuery.isPending;
  const encounters = encountersQuery.data ?? [];
  const mons = monsQuery.data ?? [];
  const routeTotal = routesQuery.data?.length ?? 0;

  const summary = loading ? null : summariseRun({ encounters, mons });
  const covered = summary?.routesCovered ?? 0;

  const actionLabel = run.status === "active" ? "Resume" : "View";
  const fights = fightsQuery.data;
  const badges = fights === undefined ? null : badgeCount(fights).earned;
  const wipedAt = fights?.find((fight) => fight.id === run.wipedAtFightId)?.name ?? null;

  return (
    <li className="flex flex-col gap-3 border-[1.5px] border-border bg-card p-4 shadow-block">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <Typography as="h2" variant="title" className="truncate">
            {run.name}
          </Typography>
          <Typography variant="body" tone="muted">
            {runSubtitle(run, wipedAt, badges)}
          </Typography>
        </div>
        {run.status === "active" && <StatusChip status="active" className="shrink-0" />}
        {run.outcome === "won" && <StatusChip status="complete" className="shrink-0" />}
        {run.outcome === "lost" && <StatusChip status="failed" className="shrink-0" />}
        {run.status === "finished" && run.outcome === null && (
          <StatusChip status="complete" className="shrink-0">
            finished
          </StatusChip>
        )}
      </div>

      {routeTotal > 0 && (
        <div
          role="progressbar"
          aria-label="Routes covered"
          aria-valuemin={0}
          aria-valuemax={routeTotal}
          aria-valuenow={covered}
          className="h-2.5 border-[1.5px] border-border bg-background"
        >
          <span
            className="block h-full bg-primary"
            style={{ width: `${String(Math.round((covered / routeTotal) * 100))}%` }}
          />
        </div>
      )}

      <dl className="flex flex-wrap gap-x-4 gap-y-1">
        <div className="flex items-baseline gap-1 text-muted-foreground">
          <Typography as="dd" variant="number" className="text-sm">
            {summary ? `${String(covered)}/${String(routeTotal)}` : "…"}
          </Typography>
          <Typography as="dt" variant="caption">
            routes
          </Typography>
        </div>
        {STAT_LABELS.map(({ key, label }) => (
          <div
            key={key}
            className={cn(
              "flex items-baseline gap-1",
              key === "dead" ? "text-destructive" : "text-muted-foreground",
            )}
          >
            <Typography as="dd" variant="number" className="text-sm">
              {summary ? summary[key] : "…"}
            </Typography>
            <Typography as="dt" variant="caption">
              {label}
            </Typography>
          </div>
        ))}
      </dl>

      <div className="flex flex-wrap items-center gap-2 border-t border-muted pt-3">
        {run.status === "active" && (
          <>
            <Button size="sm" variant="outline" onClick={() => setFinishing("won")}>
              Mark complete
            </Button>
            <Button size="sm" variant="destructive" onClick={() => setFinishing("lost")}>
              Mark failed
            </Button>
          </>
        )}
        <span className="flex-1" />
        {!confirmingDelete && (
          <Button
            size="sm"
            variant="destructive"
            disabled={loading}
            onClick={() => setConfirmingDelete(true)}
          >
            Delete
          </Button>
        )}
        <Link
          to={`/runs/${run.id}/routes`}
          className={buttonVariants({ size: "sm", variant: "outline" })}
        >
          {actionLabel}
        </Link>
      </div>

      {finishing !== null && (
        <FinishRunDialog
          open
          onOpenChange={(open) => {
            if (!open) setFinishing(null);
          }}
          run={run}
          outcome={finishing}
        />
      )}

      {confirmingDelete && summary && (
        <DeleteConfirm
          run={run}
          encounters={encounters}
          mons={mons}
          // Gated on `summary` rather than asserting `summary!.dead`, since it is null while
          // loading and the Delete button that opens this is disabled until then.
          deathCount={summary.dead}
          onCancel={() => setConfirmingDelete(false)}
        />
      )}
    </li>
  );
}

export function RunListScreen(): ReactNode {
  const runsQuery = useRuns();
  const [activeTab, setActiveTab] = useState<RunStatus>("active");
  const [search, setSearch] = useState("");

  if (runsQuery.isPending) {
    return (
      <Typography variant="body" tone="muted" className="p-4">
        Loading runs…
      </Typography>
    );
  }

  if (runsQuery.isError) {
    return (
      <Typography role="alert" variant="body" tone="alert" className="p-4">
        Could not load runs:{" "}
        {runsQuery.error instanceof Error ? runsQuery.error.message : "Unknown error"}.
      </Typography>
    );
  }

  if (runsQuery.data.length === 0) {
    return <Navigate to="/runs/new" replace />;
  }

  const runs = runsQuery.data;
  const query = search.trim().toLowerCase();
  const runsInTab = runs.filter((run) => run.status === activeTab);
  const visibleRuns = query
    ? runsInTab.filter((run) => run.name.toLowerCase().includes(query))
    : runsInTab;

  function handleSearchChange(event: ChangeEvent<HTMLInputElement>): void {
    setSearch(event.target.value);
  }

  return (
    <div>
      <ScreenHeader
        title="Runs"
        actions={
          <div className="flex w-full items-center gap-2 sm:w-auto">
            <input
              type="search"
              value={search}
              onChange={handleSearchChange}
              aria-label="Search runs"
              placeholder="search runs…"
              className="h-10 min-w-0 flex-1 border-[1.5px] border-border bg-background px-2.5 text-sm sm:w-56 sm:flex-none"
            />
            <Link to="/runs/new" className={buttonVariants({ variant: "flag", size: "header" })}>
              <span aria-hidden="true">+ </span>New run
            </Link>
          </div>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3 p-4">
        <div role="tablist" aria-label="Run status" className="flex gap-1">
          {TABS.map(({ status, label }) => {
            const count = runs.filter((run) => run.status === status).length;
            const selected = status === activeTab;
            return (
              <Button
                key={status}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => {
                  setActiveTab(status);
                }}
                size="sm"
                variant={selected ? "secondary" : "ghost"}
              >
                {/* One flex item, so the button's gap does not open up inside the brackets. */}
                <span>
                  {label} (
                  <Typography as="span" variant="number">
                    {count}
                  </Typography>
                  )
                </span>
              </Button>
            );
          })}
        </div>
      </div>

      <div className="px-4 pb-4">
        {visibleRuns.length === 0 ? (
          <Typography variant="body" tone="muted">
            {query ? `No ${activeTab} runs match "${search.trim()}".` : `No ${activeTab} runs yet.`}
          </Typography>
        ) : (
          <ul className="grid list-none grid-cols-1 gap-4 p-0 sm:grid-cols-2">
            {visibleRuns.map((run) => (
              <RunCard key={run.id} run={run} />
            ))}
            <li>
              <Link
                to="/runs/new"
                className="flex h-full min-h-40 items-center justify-center border-[1.5px] border-dashed border-placeholder p-4 text-sm text-muted-foreground"
              >
                + New run
              </Link>
            </li>
          </ul>
        )}
      </div>
    </div>
  );
}
