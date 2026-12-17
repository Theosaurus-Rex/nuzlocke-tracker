import type { StatusChipStatus } from "@/components/status-chip";

import type { RouteFilterBucket } from "./route-presentation";

export const COUNTER_CHIPS: readonly {
  bucket: RouteFilterBucket;
  status: StatusChipStatus;
  label: string;
}[] = [
  { bucket: "caught", status: "caught", label: "caught" },
  { bucket: "missed", status: "missed", label: "missed" },
  { bucket: "fainted", status: "fainted", label: "fainted" },
  { bucket: "pending", status: "pending", label: "pending" },
  { bucket: "skipped", status: "clause", label: "skipped" },
];
