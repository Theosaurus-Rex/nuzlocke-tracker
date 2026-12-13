import type { ReactNode } from "react";

import { FilterField } from "@/components/filters-panel";
import { LevelInput } from "@/components/level-input";
import { TypeFilterField } from "@/components/type-filter-field";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { MonFields } from "@/game/types";

import type { BoxFilters, HeldItemFilter } from "./box-filter";

const HELD_ITEM_OPTIONS: readonly { value: HeldItemFilter; label: string }[] = [
  { value: "any", label: "Any" },
  { value: "holding", label: "Holding" },
  { value: "none", label: "None" },
];

function parseLevel(value: string): number | null {
  return value === "" ? null : Number(value);
}

export function BoxFilterFields({
  filters,
  fields,
  onChange,
}: {
  filters: BoxFilters;
  fields: MonFields;
  onChange: (filters: BoxFilters) => void;
}): ReactNode {
  return (
    <>
      <FilterField label="Type">
        <TypeFilterField
          selected={filters.types}
          onChange={(types) => onChange({ ...filters, types })}
        />
      </FilterField>
      {fields.heldItem && (
        <FilterField label="Held item">
          <ToggleGroup
            variant="segmented"
            aria-label="Held item"
            className="self-start"
            value={filters.heldItem}
            onValueChange={(heldItem) => onChange({ ...filters, heldItem })}
          >
            {HELD_ITEM_OPTIONS.map((option) => (
              <ToggleGroupItem key={option.value} value={option.value}>
                {option.label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </FilterField>
      )}
      <FilterField label="Level">
        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1 text-sm">
            Min level
            <LevelInput
              value={filters.minLevel === null ? "" : String(filters.minLevel)}
              onValueChange={(value) => onChange({ ...filters, minLevel: parseLevel(value) })}
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Max level
            <LevelInput
              value={filters.maxLevel === null ? "" : String(filters.maxLevel)}
              onValueChange={(value) => onChange({ ...filters, maxLevel: parseLevel(value) })}
            />
          </label>
        </div>
      </FilterField>
    </>
  );
}
