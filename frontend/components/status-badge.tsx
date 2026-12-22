import type { BillStatus } from "@/lib/api/types";
import { Bi } from "@/lib/i18n/bi";
import type { LabelKey } from "@/lib/i18n/labels";
import { cn } from "./ui";

const STYLES: Record<BillStatus, string> = {
  draft: "bg-warning/12 text-[#a16207] ring-1 ring-inset ring-warning/25 dark:text-[#f3c97a]",
  confirmed: "bg-primary-green/12 text-[#157a59] ring-1 ring-inset ring-primary-green/20 dark:text-[#7dd8b8]",
  cancelled: "bg-slate-100 text-slate-600 ring-1 ring-inset ring-slate-200 dark:bg-white/5 dark:text-slate-300 dark:ring-white/10",
  void: "bg-danger/10 text-danger ring-1 ring-inset ring-danger/20",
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
