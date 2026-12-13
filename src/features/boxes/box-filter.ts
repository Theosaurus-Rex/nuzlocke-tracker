import type { Mon } from "@/domain/types";
import type { Type } from "@/game/types";

export type HeldItemFilter = "any" | "holding" | "none";

export interface BoxFilters {
  types: ReadonlySet<Type>;
  heldItem: HeldItemFilter;
  minLevel: number | null;
  maxLevel: number | null;
}

export const NO_BOX_FILTERS: BoxFilters = {
  types: new Set(),
  heldItem: "any",
  minLevel: null,
  maxLevel: null,
};

export function activeBoxFilterCount(filters: BoxFilters): number {
  return (
    (filters.types.size > 0 ? 1 : 0) +
    (filters.heldItem !== "any" ? 1 : 0) +
    (filters.minLevel !== null || filters.maxLevel !== null ? 1 : 0)
  );
}

export function filterMons(
  mons: readonly Mon[],
  filters: BoxFilters,
  typesOf: (mon: Mon) => readonly Type[] | undefined,
): Mon[] {
  return mons.filter((mon) => {
    if (filters.types.size > 0) {
      const types = typesOf(mon);
      if (!types?.some((type) => filters.types.has(type))) {
        return false;
      }
    }
    if (filters.heldItem === "holding" && mon.heldItem === null) {
      return false;
    }
    if (filters.heldItem === "none" && mon.heldItem !== null) {
      return false;
    }
    if (filters.minLevel !== null && mon.level < filters.minLevel) {
      return false;
    }
    if (filters.maxLevel !== null && mon.level > filters.maxLevel) {
      return false;
    }
    return true;
  });
}
