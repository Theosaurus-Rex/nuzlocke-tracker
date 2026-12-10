import type { ReactNode } from "react";

import { Typography } from "@/components/typography";

interface EmptyStateProps {
  title: string;
  children?: ReactNode;
  size?: "page" | "compact";
}

export function EmptyState({ title, children, size = "page" }: EmptyStateProps): ReactNode {
  if (size === "compact") {
    return (
      <div className="px-4 py-12 text-center">
        <Typography as="h2" variant="title">
          {title}
        </Typography>
        {children && (
          <Typography variant="body" tone="muted" className="mt-1">
            {children}
          </Typography>
        )}
      </div>
    );
  }
  return (
    <div className="flex flex-col items-center px-4 py-24 text-center">
      <span
        aria-hidden
        className="mb-6 size-[70px] border-[1.5px] border-dashed border-placeholder"
      />
      <Typography as="h2" variant="heading">
        {title}
      </Typography>
      {children && (
        <Typography variant="body" tone="muted" className="mt-2 max-w-sm">
          {children}
        </Typography>
      )}
    </div>
  );
}
