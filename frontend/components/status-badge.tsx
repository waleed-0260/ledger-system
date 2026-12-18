import type { BillStatus } from "@/lib/api/types";
import { Bi } from "@/lib/i18n/bi";
import type { LabelKey } from "@/lib/i18n/labels";
import { cn } from "./ui";

const STYLES: Record<BillStatus, string> = {
  draft:
    "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300",
  confirmed:
    "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300",
  cancelled: "bg-zinc-200 text-zinc-700 dark:bg-zinc-700 dark:text-zinc-300",
  void: "bg-red-100 text-red-800 dark:bg-red-500/15 dark:text-red-300",
};

const STATUS_KEYS: Record<BillStatus, LabelKey> = {
  draft: "status.draft",
  confirmed: "status.confirmed",
  cancelled: "status.cancelled",
  void: "status.void",
};

export function StatusBadge({ status }: { status: BillStatus }) {
  return (
    <span
      className={cn(
        "inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold",
        STYLES[status]
      )}
    >
      <Bi k={STATUS_KEYS[status]} layout="stacked" />
    </span>
  );
}
