import { useState, type FormEvent, type ReactNode } from "react";

import { Typography } from "@/components/typography";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  buildCause,
  CAUSE_TYPES,
  validateDeath,
  type CauseType,
  type DeathField,
} from "@/domain/death-validation";
import { boxLayout } from "@/domain/box-slots";
import { countByMonStatus } from "@/domain/derive";
import { MAX_PARTY_SIZE } from "@/domain/transitions";
import type { Death, Fight, Mon, Route, StatusCause } from "@/domain/types";
import { EncounterDialogHeader } from "@/features/encounters/encounter-dialog-header";
import { cn } from "@/lib/utils";
import { useEditDeath, useLogDeath } from "@/storage/mutations";
import { useFights, useMons, useRoutes, useRunGame } from "@/storage/queries";

import {
  ItemSelect,
  LostToField,
  OTHER_TRAINER,
  TrainerFields,
  WhoDiedField,
} from "./death-fields";
import { UndoDeathConfirm } from "./undo-death-confirm";

const UNKNOWN_ROUTE = "unknown";
const UNKNOWN_ROUTE_ITEM = { value: UNKNOWN_ROUTE, label: "Unknown" };

function livingMons(mons: readonly Mon[]): Mon[] {
  const party = mons
    .filter((mon) => mon.status === "party")
    .sort((a, b) => (a.partySlot ?? 0) - (b.partySlot ?? 0));
  const layout = boxLayout(mons);
  const box = mons
    .filter((mon) => mon.status === "box")
    .sort((a, b) => (layout.get(a.id) ?? 0) - (layout.get(b.id) ?? 0));
  return [...party, ...box];
}

function initialValuesFrom(death: Death | undefined) {
  const cause = death?.cause;
  return {
    type: cause?.type ?? "trainer",
    speciesId: cause !== undefined && "species" in cause ? cause.species : "",
    levelText: cause !== undefined && "level" in cause ? String(cause.level) : "",
    move: cause !== undefined && "move" in cause ? (cause.move ?? "") : "",
    status: cause?.type === "status" ? cause.status : "poison",
    detail: cause?.type === "other" ? cause.detail : "",
    fightChoice: (cause?.type === "trainer" ? cause.fightId : null) ?? OTHER_TRAINER,
    trainerName: cause?.type === "trainer" ? (cause.trainerName ?? "") : "",
    routeChoice: death === undefined ? null : (death.routeId ?? UNKNOWN_ROUTE),
    notes: death?.notes ?? "",
  };
}

export interface LogDeathDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  runId: string;
  death?: Death;
}

export function LogDeathDialog({
  open,
  onOpenChange,
  runId,
  death,
}: LogDeathDialogProps): ReactNode {
  const monsQuery = useMons(runId);
  const routesQuery = useRoutes(runId);
  const fightsQuery = useFights(runId);
  const generation = useRunGame(runId)?.generation;
  const allMons = monsQuery.data ?? [];
  const deadMon = death && allMons.find((mon) => mon.id === death.monId);
  const choices = death ? (deadMon ? [deadMon] : []) : livingMons(allMons);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className={cn(
          "top-0 left-0 flex h-full max-h-full w-full max-w-full flex-col gap-0 -translate-x-0 -translate-y-0 overflow-hidden rounded-none p-0",
          "sm:top-1/2 sm:left-1/2 sm:h-auto sm:max-h-[90vh] sm:w-full sm:max-w-2xl sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-xl",
        )}
      >
        <EncounterDialogHeader title={death ? "Edit death" : "Log a death"} tone="alert" />
        {choices.length > 0 && (
          <LogDeathForm
            mons={choices}
            death={death}
            routes={routesQuery.data ?? []}
            fights={fightsQuery.data ?? []}
            generation={generation}
            partyFull={countByMonStatus(allMons).party >= MAX_PARTY_SIZE}
            onDone={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

interface LogDeathFormProps {
  mons: readonly Mon[];
  death: Death | undefined;
  routes: readonly Route[];
  fights: readonly Fight[];
  generation: number | undefined;
  partyFull: boolean;
  onDone: () => void;
}

function LogDeathForm({
  mons,
  death,
  routes,
  fights,
  generation,
  partyFull,
  onDone,
}: LogDeathFormProps): ReactNode {
  const logDeath = useLogDeath();
  const editDeath = useEditDeath();
  const save = death ? editDeath : logDeath;
  const initial = initialValuesFrom(death);

  const [monChoice, setMonChoice] = useState<string | null>(null);
  const [type, setType] = useState<CauseType>(initial.type);
  const [speciesId, setSpeciesId] = useState(initial.speciesId);
  const [levelText, setLevelText] = useState(initial.levelText);
  const [move, setMove] = useState(initial.move);
  const [status, setStatus] = useState<StatusCause>(initial.status);
  const [detail, setDetail] = useState(initial.detail);
  const [fightChoice, setFightChoice] = useState(initial.fightChoice);
  const [trainerName, setTrainerName] = useState(initial.trainerName);
  const [routeChoice, setRouteChoice] = useState<string | null>(initial.routeChoice);
  const [notes, setNotes] = useState(initial.notes);
  const [submitted, setSubmitted] = useState(false);
  const [confirmingUndo, setConfirmingUndo] = useState(false);

  const mon = mons.find((m) => m.id === monChoice) ?? mons[0]!;
  const routeValue = routeChoice ?? mon.caughtRouteId ?? UNKNOWN_ROUTE;
  const routeName = (id: string | null): string | null =>
    routes.find((route) => route.id === id)?.name ?? null;

  const fightId = fightChoice === OTHER_TRAINER ? null : fightChoice;
  const values = {
    type,
    speciesId,
    level: Number(levelText),
    move,
    fightId,
    trainerName,
    status,
    detail,
  };
  const errors: Partial<Record<DeathField, string>> = submitted ? validateDeath(values) : {};

  const fightItems = [
    { value: OTHER_TRAINER, label: "Other trainer" },
    ...[...fights].sort((a, b) => a.order - b.order).map((f) => ({ value: f.id, label: f.name })),
  ];
  const routeItems = [
    UNKNOWN_ROUTE_ITEM,
    ...routes.map((route) => ({ value: route.id, label: route.name })),
  ];

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setSubmitted(true);
    if (Object.keys(validateDeath(values)).length > 0) return;

    const cause = buildCause(values);
    const routeId = routeValue === UNKNOWN_ROUTE ? null : routeValue;
    const trimmedNotes = notes.trim() === "" ? null : notes.trim();

    const saved = death
      ? editDeath.mutateAsync({ deathId: death.id, cause, routeId, notes: trimmedNotes })
      : logDeath.mutateAsync({
          monId: mon.id,
          cause,
          routeId,
          notes: trimmedNotes,
          diedAt: new Date().toISOString(),
        });
    saved.then(onDone, () => undefined);
  }

  if (confirmingUndo && death) {
    return (
      <UndoDeathConfirm
        death={death}
        mon={mon}
        partyFull={partyFull}
        onBack={() => setConfirmingUndo(false)}
        onDone={onDone}
      />
    );
  }

  return (
    <form className="flex min-h-0 flex-1 flex-col" onSubmit={handleSubmit} noValidate>
      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        <WhoDiedField
          editing={death !== undefined}
          mon={mon}
          mons={mons}
          routeName={routeName}
          onMonChange={setMonChoice}
        />

        <LostToField
          type={type}
          generation={generation}
          speciesId={speciesId}
          levelText={levelText}
          move={move}
          status={status}
          detail={detail}
          errors={errors}
          onSpeciesChange={setSpeciesId}
          onLevelChange={setLevelText}
          onMoveChange={setMove}
          onStatusChange={setStatus}
          onDetailChange={setDetail}
        />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <Typography as="span" variant="eyebrow" id="log-death-cause" className="mb-1 block">
              What killed it
            </Typography>
            <ToggleGroup
              variant="chip"
              aria-labelledby="log-death-cause"
              value={type}
              onValueChange={setType}
            >
              {CAUSE_TYPES.map((option) => (
                <ToggleGroupItem key={option} value={option}>
                  {option}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>

          <TrainerFields
            type={type}
            fightItems={fightItems}
            fightChoice={fightChoice}
            fightId={fightId}
            trainerName={trainerName}
            onFightChange={setFightChoice}
            onTrainerNameChange={setTrainerName}
          />

          <div>
            <Typography
              as="label"
              variant="eyebrow"
              htmlFor="log-death-where"
              className="mb-1 block"
            >
              Where
            </Typography>
            <ItemSelect
              id="log-death-where"
              items={routeItems}
              value={routeValue}
              onValueChange={(next) => setRouteChoice(next)}
              alignItemWithTrigger={false}
            />
          </div>

          <div>
            <Typography
              as="label"
              variant="eyebrow"
              htmlFor="log-death-notes"
              className="mb-1 block"
            >
              Notes (optional)
            </Typography>
            <Input
              id="log-death-notes"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
            />
          </div>
        </div>

        {save.isError && (
          <Typography as="p" role="alert" variant="body" tone="alert">
            Could not {death ? "save the death" : "log the death"}: {save.error?.message}. Nothing
            was saved.
          </Typography>
        )}
      </div>

      <div className="flex shrink-0 justify-end gap-2 border-t-[1.5px] border-border p-4">
        {death && (
          <Button
            type="button"
            variant="ghost"
            className="mr-auto"
            onClick={() => setConfirmingUndo(true)}
          >
            This wasn't a death
          </Button>
        )}
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" variant="alert" disabled={save.isPending}>
          {save.isPending ? "Saving…" : death ? "Save changes" : "Send to graveyard"}
        </Button>
      </div>
    </form>
  );
}
