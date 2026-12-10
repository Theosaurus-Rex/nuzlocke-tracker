import { useState, type ReactNode } from "react";

import { StatusChip } from "@/components/status-chip";
import { Typography } from "@/components/typography";
import { Button } from "@/components/ui/button";
import { useDeleteCustomFight, useUndoClearFight } from "@/storage/mutations";
import type { Fight } from "@/domain/types";

export function LogAttemptButton({
  fightName,
  onClick,
}: {
  fightName: string;
  onClick: () => void;
}): ReactNode {
  return (
    <StatusChip status="log" aria-label={`Log attempt at ${fightName}`} onClick={onClick}>
      Log
    </StatusChip>
  );
}

export function UndoClear({
  fightId,
  fightName,
  children,
}: {
  fightId: string;
  fightName: string;
  children: (button: ReactNode, confirm: ReactNode) => ReactNode;
}): ReactNode {
  const undo = useUndoClearFight();
  const [confirming, setConfirming] = useState(false);

  const button = (
    <Button
      type="button"
      size="sm"
      variant="ghost"
      aria-label={`Undo clear of ${fightName}`}
      onClick={() => setConfirming(true)}
    >
      Undo
    </Button>
  );
  const confirm = confirming ? (
    <span className="flex w-full flex-wrap items-center gap-2">
      <Typography as="span" variant="body">
        Mark {fightName} as not cleared?
      </Typography>
      <Button
        type="button"
        size="sm"
        variant="destructive"
        disabled={undo.isPending}
        onClick={() => undo.mutate(fightId, { onSuccess: () => setConfirming(false) })}
      >
        Confirm undo
      </Button>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        disabled={undo.isPending}
        onClick={() => setConfirming(false)}
      >
        Keep cleared
      </Button>
      {undo.isError && (
        <Typography as="span" role="alert" variant="body" tone="alert">
          Could not undo: {undo.error.message}
        </Typography>
      )}
    </span>
  ) : null;

  return children(confirming ? null : button, confirm);
}

export function DeleteFightButton({ fight }: { fight: Fight }): ReactNode {
  const deleteFight = useDeleteCustomFight();

  return (
    <Button
      type="button"
      size="sm"
      variant="ghost"
      aria-label={`Delete ${fight.name}`}
      disabled={deleteFight.isPending}
      onClick={() => deleteFight.mutate({ fight })}
    >
      Delete
    </Button>
  );
}
