import { btnSecondary } from "./ui";
import type { ReactNode } from "react";

export function Pagination({
  page,
  totalPages,
  total,
  onPageChange,
  labels,
}: {
  page: number;
  totalPages: number;
  total: number;
  onPageChange: (page: number) => void;
  labels?: {
    row: ReactNode;
    rows: ReactNode;
    page: ReactNode;
    of: ReactNode;
    previous: ReactNode;
    next: ReactNode;
  };
}) {
  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm print:hidden">
      <span className="text-zinc-500">
        {total} {labels ? (total === 1 ? labels.row : labels.rows) : "اندراج"} · {labels?.page ?? "صفحہ"} {page} {labels?.of ?? "از"} {totalPages}
      </span>
      <div className="flex gap-2">
        <button
          type="button"
          className={btnSecondary}
          disabled={page <= 1}
          onClick={() => onPageChange(Math.max(1, page - 1))}
        >
          {labels?.previous ?? "پچھلا"}
        </button>
        <button
          type="button"
          className={btnSecondary}
          disabled={page >= totalPages}
          onClick={() => onPageChange(Math.min(totalPages, page + 1))}
        >
          {labels?.next ?? "اگلا"}
        </button>
      </div>
    </div>
  );
}
