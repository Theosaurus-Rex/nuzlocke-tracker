import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";

import { SpeciesTypeBadge } from "@/components/species-type-badge";
import { Typography } from "@/components/typography";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { LevelInput } from "@/components/level-input";
import { BOX_SIZE, boxCount, boxLayout, firstFreeSlotInBox } from "@/domain/box-slots";
import { countByMonStatus } from "@/domain/derive";
import { validateAmendment, type EncounterField } from "@/domain/encounter-validation";
import type { MonAmendments } from "@/domain/transitions";
import type { Mon, Route, Rules } from "@/domain/types";
import { speciesDisplayName } from "@/game/pokeapi/resolve";
import { useAmendMon, useMoveBoxedMon } from "@/storage/mutations";
import { useMons, useRunFields, useRunGame } from "@/storage/queries";
import { cn, joinIds } from "@/lib/utils";

import { EncounterDialogHeader } from "./encounter-dialog-header";
import { monTitle } from "./mon-title";
import { EvolveControl } from "./evolve-control";
import { GenderField, MonTrailingFields, NicknameField, ShinyField } from "./mon-fields";
import { BoxField, PlacementField, type Placement } from "./placement-field";
import { SpeciesPicker } from "./species-picker";
import { useMonDetails } from "./use-mon-details";

function levelFromText(text: string): number {
  return Number(text);
}

export interface EditMonDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  route: Route | null;
  mon: Mon;
  rules: Rules;
}

export function EditMonDialog({
  open,
  onOpenChange,
  route,
  mon,
  rules,
}: EditMonDialogProps): ReactNode {
  const generation = useRunGame(mon.runId)?.generation;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className={cn(
          "top-0 left-0 flex h-full max-h-full w-full max-w-full flex-col gap-0 -translate-x-0 -translate-y-0 overflow-hidden rounded-none p-0",
          "sm:top-1/2 sm:left-1/2 sm:h-auto sm:max-h-[90vh] sm:w-full sm:max-w-lg sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-xl",
        )}
      >
        <EncounterDialogHeader title={route?.name ?? monTitle(mon)} />
        <EditMonForm
          mon={mon}
          runId={mon.runId}
          rules={rules}
          generation={generation}
          onDone={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  );
}

interface EditMonFormProps {
  mon: Mon;
  runId: string;
  rules: Rules;
  generation: number | undefined;
  onDone: () => void;
}

function EditMonForm({ mon, runId, rules, generation, onDone }: EditMonFormProps): ReactNode {
  const amendMon = useAmendMon();
  const fields = useRunFields(runId);
  const monsQuery = useMons(runId);
  const partyFull = countByMonStatus(monsQuery.data ?? []).party >= 6 && mon.status !== "party";
  const canPlace = mon.status !== "dead";
  const moveBoxedMon = useMoveBoxedMon();
  const [placement, setPlacement] = useState<Placement>(mon.status === "box" ? "box" : "party");
  const allMons = monsQuery.data ?? [];
  const layout = boxLayout(allMons);
  const currentSlot = layout.get(mon.id);
  const currentBox = currentSlot === undefined ? 0 : Math.floor(currentSlot / BOX_SIZE);
  const [chosenBox, setChosenBox] = useState<number | null>(null);
  const targetBox = chosenBox ?? currentBox;
  const canChooseBox = mon.status === "box" && placement === "box";

  const [pendingSpecies, setPendingSpecies] = useState(mon.speciesId);
  const [pickerValue, setPickerValue] = useState(mon.speciesId);
  const [pickingAny, setPickingAny] = useState(false);
  const randomisedEvolutions = rules.randomiser.enabled && rules.randomiser.evolutions;
  const evolved = pendingSpecies !== mon.speciesId;
  const showUndo = pickingAny || evolved;

  const speciesInputRef = useRef<HTMLInputElement>(null);
  const [undoCount, setUndoCount] = useState(0);

  useEffect(() => {
    if (undoCount > 0) speciesInputRef.current?.focus();
  }, [undoCount]);

  function handleSpeciesPick(id: string): void {
    setPickerValue(id);
    if (id !== "") setPendingSpecies(id);
  }

  function undoEvolve(): void {
    setPendingSpecies(mon.speciesId);
    setPickerValue(mon.speciesId);
    setPickingAny(false);
    setUndoCount((count) => count + 1);
  }

  const details = useMonDetails({
    nickname: mon.nickname ?? "",
    gender: mon.gender,
    nature: mon.nature,
    ability: mon.ability ?? "",
    heldItem: mon.heldItem ?? "",
    moves: mon.moves,
    shiny: mon.shiny,
  });
  const [levelText, setLevelText] = useState(String(mon.level));
  const [submitted, setSubmitted] = useState(false);

  const speciesUnresolved = pickingAny && pickerValue === "";
  const speciesError =
    submitted && speciesUnresolved ? "Pick a species from the list, or undo." : undefined;
  const speciesDescribedBy = joinIds(
    speciesError ? "edit-mon-species-error" : undefined,
    showUndo ? "edit-mon-evolved-note" : undefined,
  );

  const amendments: MonAmendments = {
    ...details.derived,
    level: levelFromText(levelText),
  };

  const errors: Partial<Record<EncounterField, string>> = submitted
    ? validateAmendment({ amendments, levelCaught: mon.levelCaught, rules })
    : {};

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setSubmitted(true);

    if (speciesUnresolved) {
      return;
    }

    if (
      Object.keys(validateAmendment({ amendments, levelCaught: mon.levelCaught, rules })).length > 0
    ) {
      return;
    }

    amendMon.mutate(
      {
        mon,
        amendments,
        evolvedTo: evolved ? pendingSpecies : undefined,
        placement: canPlace ? placement : undefined,
      },
      {
        onSuccess: () => {
          const toSlot =
            canChooseBox && targetBox !== currentBox
              ? firstFreeSlotInBox(allMons, targetBox, mon.id)
              : null;
          if (toSlot === null) {
            onDone();
            return;
          }
          moveBoxedMon.mutate({ runId, monId: mon.id, toSlot }, { onSuccess: onDone });
        },
      },
    );
  }

  return (
    <form className="flex min-h-0 flex-1 flex-col" onSubmit={handleSubmit} noValidate>
      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        {fields.shiny && (
          <div className="flex justify-end">
            <ShinyField id="edit-mon-shiny" value={details.shiny} onChange={details.setShiny} />
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Typography
              as="label"
              variant="eyebrow"
              htmlFor="edit-mon-species"
              className="mb-1 block"
            >
              Species
            </Typography>
            <div className="flex flex-wrap items-start gap-2">
              <div className="min-w-0 flex-1">
                {pickingAny ? (
                  <SpeciesPicker
                    id="edit-mon-species"
                    value={pickerValue}
                    onChange={handleSpeciesPick}
                    generation={generation}
                    aria-invalid={speciesError !== undefined}
                    aria-describedby={speciesDescribedBy}
                  />
                ) : (
                  <div className="relative">
                    <Input
                      id="edit-mon-species"
                      ref={speciesInputRef}
                      value={speciesDisplayName(pendingSpecies)}
                      readOnly
                      className="pr-16"
                      aria-describedby={speciesDescribedBy}
                    />
                    <div className="pointer-events-none absolute inset-y-0 right-1.5 flex items-center">
                      <SpeciesTypeBadge speciesId={pendingSpecies} generation={generation} />
                    </div>
                  </div>
                )}
              </div>
              {!pickingAny && (
                <EvolveControl
                  id="edit-mon-evolve"
                  speciesId={pendingSpecies}
                  gender={details.gender}
                  randomised={randomisedEvolutions}
                  onEvolve={setPendingSpecies}
                  onPickAny={() => setPickingAny(true)}
                />
              )}
            </div>
            {speciesError && (
              <Typography
                as="p"
                id="edit-mon-species-error"
                variant="body"
                tone="alert"
                className="mt-1"
              >
                {speciesError}
              </Typography>
            )}
            {showUndo && (
              <Typography
                as="p"
                id="edit-mon-evolved-note"
                variant="caption"
                tone="muted"
                className="mt-1"
              >
                {evolved && `Evolved from ${speciesDisplayName(mon.speciesId)} · `}
                <Button type="button" variant="link" size="inline" onClick={undoEvolve}>
                  Undo
                </Button>
              </Typography>
            )}
          </div>

          <NicknameField
            id="edit-mon-nickname"
            value={details.nickname}
            onChange={details.setNickname}
            required={rules.nicknamesRequired}
            error={errors.nickname}
          />

          {fields.gender && <GenderField value={details.gender} onChange={details.setGender} />}

          <div>
            <Typography
              as="label"
              variant="eyebrow"
              htmlFor="edit-mon-level-caught"
              className="mb-1 block"
            >
              Level caught
            </Typography>
            <Input
              id="edit-mon-level-caught"
              className="font-mono"
              value={String(mon.levelCaught)}
              readOnly
            />
          </div>

          <div>
            <Typography
              as="label"
              variant="eyebrow"
              htmlFor="edit-mon-level"
              className="mb-1 block"
            >
              Current level
            </Typography>
            <LevelInput
              id="edit-mon-level"
              className="font-mono"
              value={levelText}
              onValueChange={setLevelText}
              aria-invalid={errors.level !== undefined}
              aria-describedby={errors.level ? "edit-mon-level-error" : undefined}
            />
            {errors.level && (
              <Typography
                as="p"
                id="edit-mon-level-error"
                variant="body"
                tone="alert"
                className="mt-1"
              >
                {errors.level}
              </Typography>
            )}
          </div>

          <MonTrailingFields idPrefix="edit-mon" fields={fields} details={details} />
        </div>

        {amendMon.isError && (
          <Typography as="p" role="alert" variant="body" tone="alert">
            Could not save changes:{" "}
            {amendMon.error instanceof Error ? amendMon.error.message : "Unknown error"}. Nothing
            was saved.
          </Typography>
        )}
      </div>

      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t-[1.5px] border-border p-4">
        {canPlace ? (
          <div className="flex flex-wrap gap-2">
            <PlacementField
              id="edit-mon-placement"
              value={placement}
              onChange={setPlacement}
              partyFull={partyFull}
            />
            {canChooseBox && (
              <BoxField
                id="edit-mon-box"
                value={targetBox}
                count={boxCount(layout.values())}
                onChange={setChosenBox}
              />
            )}
          </div>
        ) : (
          <span />
        )}

        <div className="flex gap-2">
          <Button type="button" variant="outline" onClick={onDone}>
            Cancel
          </Button>
          <Button type="submit" disabled={amendMon.isPending || moveBoxedMon.isPending}>
            {amendMon.isPending || moveBoxedMon.isPending ? "Saving…" : "Save changes"}
          </Button>
        </div>
      </div>
    </form>
  );
}
