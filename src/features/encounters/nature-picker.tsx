import type { ReactNode } from "react";

import { natures, type NatureDef, type StatName } from "@/game/natures";

import { ComboboxField, type ComboboxItem } from "./combobox-field";

const STAT_LABELS: Record<StatName, string> = {
  attack: "Atk",
  defense: "Def",
  specialAttack: "Sp. Atk",
  specialDefense: "Sp. Def",
  speed: "Spe",
};

export interface NaturePickerProps {
  id: string;
  value: string;
  onChange: (nature: string) => void;
}

function toItem(nature: NatureDef): ComboboxItem {
  return {
    id: nature.name,
    label: nature.name,
    hint:
      nature.raises && nature.lowers
        ? `+${STAT_LABELS[nature.raises]} −${STAT_LABELS[nature.lowers]}`
        : undefined,
  };
}

function search(query: string): ComboboxItem[] {
  const needle = query.trim().toLowerCase();
  const matching = natures.filter((n) => n.name.toLowerCase().includes(needle));
  const prefixed = matching.filter((n) => n.name.toLowerCase().startsWith(needle));
  const rest = matching.filter((n) => !prefixed.includes(n));
  return [...prefixed, ...rest].map(toItem);
}

function resolve(text: string): string {
  const needle = text.trim().toLowerCase();
  return natures.find((n) => n.name.toLowerCase() === needle)?.name ?? "";
}

function displayName(id: string): string {
  return id;
}

export function NaturePicker({ id, value, onChange }: NaturePickerProps): ReactNode {
  return (
    <ComboboxField
      id={id}
      value={value}
      onChange={onChange}
      search={search}
      resolve={resolve}
      displayName={displayName}
      placeholder="Select a nature"
      showAllOnEmpty
    />
  );
}
