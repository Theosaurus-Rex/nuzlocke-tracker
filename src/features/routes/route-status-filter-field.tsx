import type { ReactNode } from "react";

import { SquareCheckbox } from "@/components/square-checkbox";
import { StatusChip } from "@/components/status-chip";

import { COUNTER_CHIPS } from "./counter-chips";
import type { RouteFilterBucket } from "./route-presentation";

export function RouteStatusFilterField({
  selected,
  onToggle,
}: {
  selected: ReadonlySet<RouteFilterBucket>;
  onToggle: (bucket: RouteFilterBucket) => void;
}): ReactNode {
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(calc(1.5rem+84px),1fr))] gap-2">
      {COUNTER_CHIPS.map(({ bucket, status, label }) => (
        <div key={bucket} className="flex items-center gap-2">
          <SquareCheckbox
            id={`status-filter-${bucket}`}
            checked={selected.has(bucket)}
            onChange={() => onToggle(bucket)}
          />
          <label htmlFor={`status-filter-${bucket}`} className="cursor-pointer">
            <StatusChip status={status}>{label}</StatusChip>
          </label>
        </div>
      ))}
    </div>
  );
}
