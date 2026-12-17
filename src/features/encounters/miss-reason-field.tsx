import type { ReactNode } from "react";

import { Typography } from "@/components/typography";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { MissReason } from "@/domain/types";

const MISS_REASONS: { value: MissReason; label: string }[] = [
  { value: "fainted", label: "Knocked out" },
  { value: "fled", label: "Fled" },
];

export interface MissReasonFieldProps {
  id: string;
  value: MissReason | null;
  onChange: (value: MissReason) => void;
}

export function MissReasonField({ id, value, onChange }: MissReasonFieldProps): ReactNode {
  return (
    <div>
      <Typography as="span" variant="eyebrow" id={id} className="mb-1 block">
        What happened
      </Typography>
      <ToggleGroup<MissReason | "">
        variant="segmented"
        aria-labelledby={id}
        value={value ?? ""}
        onValueChange={(next) => {
          if (next !== "") onChange(next);
        }}
      >
        {MISS_REASONS.map((option) => (
          <ToggleGroupItem key={option.value} value={option.value}>
            {option.label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  );
}
