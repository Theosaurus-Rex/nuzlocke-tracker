import { Pressable } from "@/components/pressable";
import type { ReactNode } from "react";

import type { Mon } from "@/domain/types";

import { monTitle } from "./mon-title";

export function EditMonButton({ mon, onEdit }: { mon: Mon; onEdit: () => void }): ReactNode {
  return (
    <Pressable
      aria-label={`Edit ${monTitle(mon)}`}
      onClick={onEdit}
      className="absolute inset-0 z-10"
    />
  );
}
