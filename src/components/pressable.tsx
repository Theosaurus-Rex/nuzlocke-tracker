import type { ComponentProps, ReactNode } from "react";

import { cn } from "@/lib/utils";

export function Pressable({ className, ...props }: ComponentProps<"button">): ReactNode {
  return (
    <button
      type="button"
      className={cn(
        "cursor-pointer focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-default",
        className,
      )}
      {...props}
    />
  );
}
