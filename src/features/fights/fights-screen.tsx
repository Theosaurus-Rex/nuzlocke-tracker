import { useState, type ReactNode } from "react";
import { Navigate, useParams } from "react-router";

import { ScreenHeader } from "@/components/screen-header";
import { StatusChip } from "@/components/status-chip";
import { EmptyState } from "@/components/empty-state";
import { Typography } from "@/components/typography";
import { Button } from "@/components/ui/button";
import { badgeCount, buildFightSections } from "@/domain/fight-list";
import type { Fight } from "@/domain/types";
import {
  useDeaths,
  useFights,
  useMons,
  useRun,
  useRunGame,
  useCurrentLevelCaps,
} from "@/storage/queries";

import { AddFightDialog } from "./add-fight-dialog";
import { FightCardList } from "./fight-card-list";
import { FightTable } from "./fight-table";
import { numberedFightLabels } from "./loss-names";
import { LogAttemptDialog } from "./log-attempt-dialog";

export function FightsScreen(): ReactNode {
  const { runId } = useParams<{ runId: string }>();
  const runQuery = useRun(runId ?? "");
  const game = useRunGame(runId ?? "");
  const fightsQuery = useFights(runId ?? "");
  const tableCaps = useCurrentLevelCaps(runId ?? "");
  const deathsQuery = useDeaths(runId ?? "");
  const monsQuery = useMons(runId);
  const [adding, setAdding] = useState(false);
  const [logging, setLogging] = useState<{ fight: Fight; label: string } | null>(null);

  if (!runId) {
    return <Navigate to="/" replace />;
  }

  const run = runQuery.data;
  const fights = fightsQuery.data ?? [];
  const loaded = !runQuery.isPending && !fightsQuery.isPending && !deathsQuery.isPending;
  const deaths = deathsQuery.data ?? [];
  const defs = new Map(
    (game?.fights ?? []).map((def) => [
      def.id,
      { ...def, ace: Math.max(...def.roster.map((mon) => mon.level)) },
    ]),
  );
  const sections = buildFightSections(fights, (id) => defs.get(id), deaths, game?.league);
  const monsById = new Map((monsQuery.data ?? []).map((mon) => [mon.id, mon]));
  const { earned, total } = badgeCount(fights);
  const caps = run?.rules.levelCaps ? tableCaps : [];
  const capLabels = caps.map(({ path, cap }) =>
    path === null ? `Cap L${String(cap)}` : `${path} L${String(cap)}`,
  );
  const onLog = (fight: Fight, label: string): void => setLogging({ fight, label });
  const allRows = sections.flatMap((section) => section.rows);
  const labels = numberedFightLabels(
    allRows.map((row) => ({ id: row.fight.id, name: row.fight.name, badge: row.badge })),
  );
  const pending = allRows
    .filter((row) => row.state !== "cleared")
    .map((row) => ({ id: row.fight.id, label: labels.get(row.fight.id) ?? row.fight.name }));
  const badges = `${String(earned)} of ${String(total)} badges`;

  return (
    <div>
      <ScreenHeader
        title="Gyms & Elite Four"
        actions={
          <div className="flex items-center gap-2">
            <div className="hidden items-center gap-2 md:flex">
              <StatusChip status="caught">{badges}</StatusChip>
              {capLabels.map((label) => (
                <StatusChip key={label} status="pending">
                  {label}
                </StatusChip>
              ))}
            </div>
            <Button
              type="button"
              variant="outline"
              size="header"
              aria-label="Add fight"
              disabled={!loaded}
              onClick={() => setAdding(true)}
            >
              <span aria-hidden="true" className="sm:hidden">
                + Fight
              </span>
              <span aria-hidden="true" className="hidden sm:inline">
                + Add fight
              </span>
            </Button>
          </div>
        }
      >
        <Typography as="p" variant="body" tone="muted" className="md:hidden">
          {[badges, ...capLabels.map((label) => label.replace(/^Cap/, "cap"))].join(" · ")}
        </Typography>
      </ScreenHeader>
      {loaded && sections.length === 0 && (
        <EmptyState title="No fights yet">
          Add the gyms and bosses you want to track with Add fight.
        </EmptyState>
      )}
      {loaded && sections.length > 0 && (
        <>
          <div className="hidden md:block">
            <FightTable sections={sections} monsById={monsById} onLog={onLog} deaths={deaths} />
          </div>
          <div className="md:hidden">
            <FightCardList sections={sections} monsById={monsById} onLog={onLog} deaths={deaths} />
          </div>
        </>
      )}
      {adding && (
        <AddFightDialog
          open
          onOpenChange={(open) => {
            if (!open) setAdding(false);
          }}
          runId={runId}
          pending={pending}
        />
      )}
      {logging !== null && (
        <LogAttemptDialog
          open
          onOpenChange={(open) => {
            if (!open) setLogging(null);
          }}
          runId={runId}
          fightId={logging.fight.id}
          label={logging.label}
        />
      )}
    </div>
  );
}
