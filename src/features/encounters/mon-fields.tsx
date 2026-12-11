import { StarIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Toggle } from "@/components/ui/toggle-group";
import { Typography } from "@/components/typography";
import type { Gender } from "@/domain/types";
import type { MonFields } from "@/game/types";
import { cn } from "@/lib/utils";

import { AbilityPicker } from "./ability-picker";
import { ItemPicker } from "./item-picker";
import { MovesetField } from "./moveset-field";
import { NaturePicker } from "./nature-picker";
import type { MonDetails } from "./use-mon-details";

const GENDERS: { value: Gender; label: string }[] = [
  { value: "male", label: "Male" },
  { value: "female", label: "Female" },
  { value: "genderless", label: "Genderless" },
];

export interface NicknameFieldProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
  required: boolean;
  error?: string;
}

export function NicknameField({
  id,
  value,
  onChange,
  required,
  error,
}: NicknameFieldProps): ReactNode {
  const errorId = `${id}-error`;

  return (
    <div>
      <Typography as="label" variant="eyebrow" htmlFor={id} className="mb-1 block">
        Nickname{required && <span aria-hidden="true"> *</span>}
      </Typography>
      <Input
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={error !== undefined}
        aria-describedby={error ? errorId : undefined}
      />
      {error && (
        <Typography as="p" id={errorId} variant="body" tone="alert" className="mt-1">
          {error}
        </Typography>
      )}
    </div>
  );
}

export interface GenderFieldProps {
  value: Gender | null;
  onChange: (value: Gender | null) => void;
}

export function GenderField({ value, onChange }: GenderFieldProps): ReactNode {
  return (
    <div>
      <Typography as="span" variant="eyebrow" className="mb-1 block">
        Gender
      </Typography>
      <div role="radiogroup" aria-label="Gender" className="flex gap-2">
        {GENDERS.map((option) => (
          <Button
            key={option.value}
            type="button"
            size="sm"
            variant={value === option.value ? "secondary" : "outline"}
            role="radio"
            aria-checked={value === option.value}
            onClick={() => onChange(value === option.value ? null : option.value)}
          >
            {option.label}
          </Button>
        ))}
      </div>
    </div>
  );
}

export interface ShinyFieldProps {
  id: string;
  value: boolean;
  onChange: (value: boolean) => void;
  locked?: boolean;
}

/** A square toggle button rather than a checkbox, matching the star drawn in the frames. */
export function ShinyField({ id, value, onChange, locked = false }: ShinyFieldProps): ReactNode {
  return (
    <div className="flex items-center gap-2">
      <Typography as="label" variant="eyebrow" tone="ink" htmlFor={id}>
        Shiny
      </Typography>
      <Toggle id={id} pressed={value} disabled={locked} onPressedChange={onChange}>
        <StarIcon aria-hidden="true" className={cn("size-4", value && "fill-current")} />
      </Toggle>
    </div>
  );
}

export interface NatureFieldProps {
  id: string;
  value: string | null;
  onChange: (value: string | null) => void;
}

export function NatureField({ id, value, onChange }: NatureFieldProps): ReactNode {
  return (
    <div>
      <Typography as="label" variant="eyebrow" htmlFor={id} className="mb-1 block">
        Nature
      </Typography>
      <NaturePicker
        id={id}
        value={value ?? ""}
        onChange={(next) => onChange(next === "" ? null : next)}
      />
    </div>
  );
}

export interface AbilityFieldProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
}

export function AbilityField({ id, value, onChange, error }: AbilityFieldProps): ReactNode {
  const errorId = `${id}-error`;

  return (
    <div>
      <Typography as="label" variant="eyebrow" htmlFor={id} className="mb-1 block">
        Ability
      </Typography>
      <AbilityPicker
        id={id}
        value={value}
        onChange={onChange}
        aria-invalid={error !== undefined}
        aria-describedby={error ? errorId : undefined}
      />
      {error && (
        <Typography as="p" id={errorId} variant="body" tone="alert" className="mt-1">
          {error}
        </Typography>
      )}
    </div>
  );
}

export interface HeldItemFieldProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
}

export function HeldItemField({ id, value, onChange, error }: HeldItemFieldProps): ReactNode {
  const errorId = `${id}-error`;

  return (
    <div>
      <Typography as="label" variant="eyebrow" htmlFor={id} className="mb-1 block">
        Held item
      </Typography>
      <ItemPicker
        id={id}
        value={value}
        onChange={onChange}
        aria-invalid={error !== undefined}
        aria-describedby={error ? errorId : undefined}
      />
      {error && (
        <Typography as="p" id={errorId} variant="body" tone="alert" className="mt-1">
          {error}
        </Typography>
      )}
    </div>
  );
}

export interface MonTrailingFieldsProps {
  idPrefix: string;
  fields: MonFields;
  details: MonDetails;
}

export function MonTrailingFields({
  idPrefix,
  fields,
  details,
}: MonTrailingFieldsProps): ReactNode {
  return (
    <>
      {fields.nature && (
        <NatureField
          id={`${idPrefix}-nature`}
          value={details.nature}
          onChange={details.setNature}
        />
      )}

      {fields.ability && (
        <AbilityField
          id={`${idPrefix}-ability`}
          value={details.ability}
          onChange={details.setAbility}
        />
      )}

      {fields.heldItem && (
        <HeldItemField
          id={`${idPrefix}-held-item`}
          value={details.heldItem}
          onChange={details.setHeldItem}
        />
      )}

      <div className="sm:col-span-2">
        <MovesetField id={`${idPrefix}-move`} value={details.moves} onChange={details.setMoves} />
      </div>
    </>
  );
}
