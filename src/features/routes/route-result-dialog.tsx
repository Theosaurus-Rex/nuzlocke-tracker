import { useState, type ReactNode } from "react";

import { SpeciesSprite } from "@/components/species-sprite";
import { Typography } from "@/components/typography";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import type { RouteRow } from "@/domain/route-rows";
import type { MissReason } from "@/domain/types";
import { EncounterDialogHeader } from "@/features/encounters/encounter-dialog-header";
import { MissReasonField } from "@/features/encounters/miss-reason-field";
import { speciesDisplayName } from "@/game/pokeapi/resolve";
import { useSetMissReason } from "@/storage/mutations";

export interface RouteResultDialogProps {
  row: RouteRow;
  onClose: () => void;
  onReset: (row: RouteRow) => void;
}

export function RouteResultDialog({ row, onClose, onReset }: RouteResultDialogProps): ReactNode {
  const encounter = row.encounter;
  const setMissReason = useSetMissReason();
  const [missReason, setMissReasonChoice] = useState<MissReason | null>(
    encounter?.missReason ?? null,
  );

  if (encounter === null) return null;

  const missed = row.status === "missed";
  const speciesId = encounter.speciesId;
  const changed = missed && missReason !== null && missReason !== encounter.missReason;

  const current = encounter;
  function handleSave(): void {
    if (missReason === null) return;
    setMissReason.mutate({ encounterId: current.id, missReason }, { onSuccess: onClose });
  }

  return (
    <Dialog
      open
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
    >
      <DialogContent showCloseButton={false} className="gap-0 p-0">
        <EncounterDialogHeader title={row.route.name} tag={missed ? "missed" : "skipped"} />
        <div className="space-y-4 p-4">
          {speciesId !== null ? (
            <div className="flex items-center gap-3">
              <SpeciesSprite speciesId={speciesId} shiny={false} size={40} variant="icon" />
              <Typography as="p" variant="body">
                {speciesDisplayName(speciesId)}
                {encounter.level !== null && (
                  <>
                    {" "}
                    &middot;{" "}
                    <Typography as="span" variant="number">
                      L{encounter.level}
                    </Typography>
                  </>
                )}
              </Typography>
            </div>
          ) : (
            <Typography as="p" variant="body" tone="muted">
              {missed ? "No species was logged for this miss." : "This route was skipped."}
            </Typography>
          )}
          {!missed && speciesId !== null && (
            <Typography as="p" variant="body" tone="muted">
              This route was skipped.
            </Typography>
          )}

          {missed && (
            <MissReasonField
              id="route-result-miss-reason"
              value={missReason}
              onChange={setMissReasonChoice}
            />
          )}

          {setMissReason.isError && (
            <Typography as="p" role="alert" variant="body" tone="alert">
              Could not save the reason:{" "}
              {setMissReason.error instanceof Error ? setMissReason.error.message : "Unknown error"}
              . Nothing was saved.
            </Typography>
          )}
        </div>
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t-[1.5px] border-border p-4">
          <Button type="button" variant="outline" onClick={() => onReset(row)}>
            Reset
          </Button>
          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={onClose}>
              {missed ? "Cancel" : "Close"}
            </Button>
            {missed && (
              <Button
                type="button"
                disabled={!changed || setMissReason.isPending}
                onClick={handleSave}
              >
                {setMissReason.isPending ? "Saving…" : "Save"}
              </Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
