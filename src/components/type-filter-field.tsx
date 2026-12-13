import type { ReactNode } from "react";

import { SquareCheckbox } from "@/components/square-checkbox";
import { TypeBadge, type TypeBadgeType } from "@/components/type-badge";
import { TYPES, type Type } from "@/game/types";

const FILTER_TYPES = TYPES.filter((type): type is TypeBadgeType => type !== "unknown");

export function TypeFilterField({
  selected,
  onChange,
}: {
  selected: ReadonlySet<Type>;
  onChange: (selected: Set<Type>) => void;
}): ReactNode {
  const toggle = (type: Type) => {
    const next = new Set(selected);
    if (!next.delete(type)) {
      next.add(type);
    }
    onChange(next);
  };

  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(calc(1.5rem+84px),1fr))] gap-2">
      {FILTER_TYPES.map((type) => (
        <div key={type} className="flex items-center gap-2">
          <SquareCheckbox
            id={`type-filter-${type}`}
            checked={selected.has(type)}
            onChange={() => toggle(type)}
          />
          <label htmlFor={`type-filter-${type}`} className="cursor-pointer">
            <TypeBadge type={type} />
          </label>
        </div>
      ))}
    </div>
  );
}
