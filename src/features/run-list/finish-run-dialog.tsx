import { useState, type FormEvent, type ReactNode } from "react";

import { Typography } from "@/components/typography";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { EncounterDialogHeader } from "@/features/encounters/encounter-dialog-header";
import { ItemSelect } from "@/features/graveyard/death-fields";
import type { Run, RunOutcome } from "@/domain/types";
import { useFinishRun } from "@/storage/mutations";
import { useFights } from "@/storage/queries";

const NO_FIGHT = "no-fight";

export interface FinishRunDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  run: Run;
  outcome: RunOutcome;
}

export function FinishRunDialog({
  open,
  onOpenChange,
  run,
  outcome,
}: FinishRunDialogProps): ReactNode {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent showCloseButton={false} className="gap-0 p-0">
        <EncounterDialogHeader
          title={outcome === "won" ? "Mark run complete" : "Mark run failed"}
          tone={outcome === "won" ? "flag" : "alert"}
          tag={null}
        />
        <FinishRunForm run={run} outcome={outcome} onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function FinishRunForm({
  run,
  outcome,
  onDone,
}: {
  run: Run;
  outcome: RunOutcome;
  onDone: () => void;
}): ReactNode {
  const finishRun = useFinishRun();
  const fightsQuery = useFights(run.id);
  const [fightChoice, setFightChoice] = useState(NO_FIGHT);

  const fightItems = [
    { value: NO_FIGHT, label: "Not recorded" },
    ...[...(fightsQuery.data ?? [])]
      .sort((a, b) => a.order - b.order)
      .map((fight) => ({ value: fight.id, label: fight.name })),
  ];

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    finishRun
      .mutateAsync({
        runId: run.id,
        outcome,
        wipedAtFightId: outcome === "lost" && fightChoice !== NO_FIGHT ? fightChoice : null,
      })
      .then(onDone, () => undefined);
  }

  return (
    <form className="flex flex-col" onSubmit={handleSubmit}>
      <div className="space-y-4 p-4">
        <Typography as="p" variant="body">
          {outcome === "won"
            ? `Mark ${run.name} as complete? It moves to Finished and cannot be reopened.`
            : `Mark ${run.name} as failed? It moves to Finished and cannot be reopened.`}
        </Typography>
        {outcome === "lost" && (
          <div>
            <Typography
              as="label"
              variant="eyebrow"
              htmlFor="finish-run-fight"
              className="mb-1 block"
            >
              Wiped at
            </Typography>
            <ItemSelect
              id="finish-run-fight"
              items={fightItems}
              value={fightChoice}
              onValueChange={(next) => setFightChoice(next ?? NO_FIGHT)}
            />
          </div>
        )}
        {finishRun.isError && (
          <Typography as="p" role="alert" variant="body" tone="alert">
            Could not finish the run: {finishRun.error.message}. Nothing was saved.
          </Typography>
        )}
      </div>
      <div className="flex shrink-0 justify-end gap-2 border-t-[1.5px] border-border p-4">
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button
          type="submit"
          variant={outcome === "won" ? "default" : "alert"}
          disabled={finishRun.isPending}
        >
          {finishRun.isPending ? "Saving…" : outcome === "won" ? "Mark complete" : "Mark failed"}
        </Button>
      </div>
    </form>
  );
}
