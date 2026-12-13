import type { ReactNode } from "react";

import { Typography } from "@/components/typography";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";

export function FiltersPanel({
  activeCount,
  onClear,
  children,
}: {
  activeCount: number;
  onClear: () => void;
  children: ReactNode;
}): ReactNode {
  return (
    <Popover>
      <PopoverTrigger render={<Button type="button" variant="outline" size="lg" />}>
        {activeCount > 0 ? `Filters · ${activeCount}` : "Filters"}
      </PopoverTrigger>
      <PopoverContent>
        <div className="flex items-center justify-between gap-3">
          <PopoverTitle render={<Typography variant="title" as="h2" />}>Filters</PopoverTitle>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={activeCount === 0}
            onClick={onClear}
          >
            Clear
          </Button>
        </div>
        <div className="mt-3 flex flex-col gap-4">{children}</div>
      </PopoverContent>
    </Popover>
  );
}

export function FilterField({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}): ReactNode {
  return (
    <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
      <Typography variant="eyebrow" as="legend" className="mb-2 p-0">
        {label}
      </Typography>
      {children}
    </fieldset>
  );
}
