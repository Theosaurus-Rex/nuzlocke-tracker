import type { ReactNode } from "react";

import { SpeciesSprite } from "@/components/species-sprite";
import { Typography } from "@/components/typography";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { STATUS_CAUSES, type CauseType, type DeathField } from "@/domain/death-validation";
import type { Mon, StatusCause } from "@/domain/types";
import { speciesDisplayName } from "@/game/pokeapi/resolve";
import { genderSymbol } from "@/lib/gender";
import { joinPresent } from "@/lib/join-present";

import { AttackerFields } from "./attacker-fields";
import { titleCase } from "./cause-text";

export const OTHER_TRAINER = "other-trainer";
const STATUS_ITEMS = STATUS_CAUSES.map((status) => ({ value: status, label: titleCase(status) }));

interface SelectOption {
  value: string;
  label: string;
}

function FieldError({ id, message }: { id: string; message: string | undefined }): ReactNode {
  return message === undefined ? null : (
    <Typography as="p" id={id} variant="body" tone="alert" className="mt-1">
      {message}
    </Typography>
  );
}

export function ItemSelect<T extends string>({
  id,
  items,
  value,
  onValueChange,
  alignItemWithTrigger,
}: {
  id: string;
  items: readonly { value: T; label: string }[];
  value: T;
  onValueChange: (next: T | null) => void;
  alignItemWithTrigger?: boolean;
}): ReactNode {
  return (
    <Select items={items} value={value} onValueChange={onValueChange}>
      <SelectTrigger id={id} className="w-full">
        <SelectValue />
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={alignItemWithTrigger}>
        {items.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function monLabel(mon: Mon): string {
  const species = speciesDisplayName(mon.speciesId);
  return mon.nickname !== null ? `“${mon.nickname}” ${species}` : species;
}

function MonOption({
  mon,
  routeName,
}: {
  mon: Mon;
  routeName: (id: string | null) => string | null;
}): ReactNode {
  return (
    <span className="flex items-center gap-3 text-left">
      <SpeciesSprite speciesId={mon.speciesId} shiny={mon.shiny} gender={mon.gender} size={40} />
      <span className="flex flex-col">
        <span className="font-bold">{monLabel(mon)}</span>
        <span className="text-xs text-muted-foreground">
          {joinPresent([
            [genderSymbol(mon.gender), `L${String(mon.level)}`].filter(Boolean).join(" "),
            routeName(mon.caughtRouteId),
          ])}
        </span>
      </span>
    </span>
  );
}

export function WhoDiedField({
  editing,
  mon,
  mons,
  routeName,
  onMonChange,
}: {
  editing: boolean;
  mon: Mon;
  mons: readonly Mon[];
  routeName: (id: string | null) => string | null;
  onMonChange: (id: string | null) => void;
}): ReactNode {
  const monItems = mons.map((m) => ({ value: m.id, label: monLabel(m) }));
  return (
    <div>
      {editing ? (
        <Typography as="span" id="log-death-mon-label" variant="eyebrow" className="mb-1 block">
          Who died
        </Typography>
      ) : (
        <Typography as="label" variant="eyebrow" htmlFor="log-death-mon" className="mb-1 block">
          Who died
        </Typography>
      )}
      {editing ? (
        <div
          role="group"
          aria-labelledby="log-death-mon-label"
          className="border-[1.5px] border-border bg-card px-3 py-2"
        >
          <MonOption mon={mon} routeName={routeName} />
        </div>
      ) : (
        <Select items={monItems} value={mon.id} onValueChange={(next) => onMonChange(next)}>
          <SelectTrigger
            id="log-death-mon"
            className="w-full bg-card py-2 data-[size=default]:h-auto"
          >
            <SelectValue>
              {(id: string) => (
                <MonOption mon={mons.find((m) => m.id === id) ?? mon} routeName={routeName} />
              )}
            </SelectValue>
          </SelectTrigger>
          <SelectContent alignItemWithTrigger={false}>
            {mons.map((m) => (
              <SelectItem key={m.id} value={m.id}>
                <MonOption mon={m} routeName={routeName} />
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </div>
  );
}

export function LostToField({
  type,
  generation,
  speciesId,
  levelText,
  move,
  status,
  detail,
  errors,
  onSpeciesChange,
  onLevelChange,
  onMoveChange,
  onStatusChange,
  onDetailChange,
}: {
  type: CauseType;
  generation: number | undefined;
  speciesId: string;
  levelText: string;
  move: string;
  status: StatusCause;
  detail: string;
  errors: Partial<Record<DeathField, string>>;
  onSpeciesChange: (value: string) => void;
  onLevelChange: (value: string) => void;
  onMoveChange: (value: string) => void;
  onStatusChange: (value: StatusCause) => void;
  onDetailChange: (value: string) => void;
}): ReactNode {
  if (type === "trainer" || type === "wild") {
    return (
      <div role="group" aria-labelledby="log-death-lost-to">
        <Typography as="span" variant="eyebrow" id="log-death-lost-to" className="mb-1 block">
          Lost to *
        </Typography>
        <AttackerFields
          idPrefix="log-death"
          generation={generation}
          speciesId={speciesId}
          levelText={levelText}
          move={move}
          errors={errors}
          onSpeciesChange={onSpeciesChange}
          onLevelChange={onLevelChange}
          onMoveChange={onMoveChange}
        />
      </div>
    );
  }
  return (
    <div>
      <Typography
        as="label"
        variant="eyebrow"
        htmlFor="log-death-lost-to-field"
        className="mb-1 block"
      >
        Lost to *
      </Typography>
      {type === "status" ? (
        <ItemSelect
          id="log-death-lost-to-field"
          items={STATUS_ITEMS}
          value={status}
          onValueChange={(next) => onStatusChange(next!)}
        />
      ) : (
        <>
          <Input
            id="log-death-lost-to-field"
            value={detail}
            onChange={(event) => onDetailChange(event.target.value)}
            aria-invalid={errors.detail !== undefined}
            aria-describedby={errors.detail ? "log-death-detail-error" : undefined}
          />
          <FieldError id="log-death-detail-error" message={errors.detail} />
        </>
      )}
    </div>
  );
}

export function TrainerFields({
  type,
  fightItems,
  fightChoice,
  fightId,
  trainerName,
  onFightChange,
  onTrainerNameChange,
}: {
  type: CauseType;
  fightItems: readonly SelectOption[];
  fightChoice: string;
  fightId: string | null;
  trainerName: string;
  onFightChange: (value: string) => void;
  onTrainerNameChange: (value: string) => void;
}): ReactNode {
  return (
    <>
      {type === "trainer" && (
        <div>
          <Typography as="label" variant="eyebrow" htmlFor="log-death-fight" className="mb-1 block">
            Trainer
          </Typography>
          <ItemSelect
            id="log-death-fight"
            items={fightItems}
            value={fightChoice}
            onValueChange={(next) => onFightChange(next ?? OTHER_TRAINER)}
            alignItemWithTrigger={false}
          />
        </div>
      )}

      {type === "trainer" && fightId === null && (
        <div>
          <Typography
            as="label"
            variant="eyebrow"
            htmlFor="log-death-trainer"
            className="mb-1 block"
          >
            Trainer name (optional)
          </Typography>
          <Input
            id="log-death-trainer"
            value={trainerName}
            onChange={(event) => onTrainerNameChange(event.target.value)}
          />
        </div>
      )}
    </>
  );
}
