import { useState, type FormEvent, type ReactNode } from "react";

import { Typography } from "@/components/typography";
import { Button } from "@/components/ui/button";
import type { Death, Mon } from "@/domain/types";
import { monTitle } from "@/features/encounters/mon-title";
import { PlacementField, type Placement } from "@/features/encounters/placement-field";
import { useUndoDeath } from "@/storage/mutations";

interface UndoDeathConfirmProps {
  death: Death;
  mon: Mon;
  partyFull: boolean;
  onBack: () => void;
  onDone: () => void;
}

export function UndoDeathConfirm({
  death,
  mon,
  partyFull,
  onBack,
  onDone,
}: UndoDeathConfirmProps): ReactNode {
  const undoDeath = useUndoDeath();
  const [placement, setPlacement] = useState<Placement>("box");

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    undoDeath.mutateAsync({ deathId: death.id, placement }).then(onDone, () => undefined);
  }

  return (
    <form className="flex min-h-0 flex-1 flex-col" onSubmit={handleSubmit}>
      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        <Typography as="p" variant="body">
          Bring {monTitle(mon)} back? This deletes the death record.
        </Typography>
        <PlacementField
          id="undo-death-placement"
          value={placement}
          onChange={setPlacement}
          partyFull={partyFull}
        />
        {undoDeath.isError && (
          <Typography as="p" role="alert" variant="body" tone="alert">
            Could not bring the mon back: {undoDeath.error.message}. Nothing was saved.
          </Typography>
        )}
      </div>
      <div className="flex shrink-0 justify-end gap-2 border-t-[1.5px] border-border p-4">
        <Button type="button" variant="outline" onClick={onBack}>
          Back
        </Button>
        <Button type="submit" disabled={undoDeath.isPending}>
          {undoDeath.isPending ? "Bringing back…" : "Bring back"}
        </Button>
      </div>
    </form>
  );
}
