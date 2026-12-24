"use client";

import { biText as screenText } from "@/lib/i18n/bi";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { listBills } from "@/lib/api/bills";
import { formatDate, formatPKR } from "@/lib/format";
import { Bi } from "@/lib/i18n/bi";
import { card } from "./ui";

export function ResumeDrafts({ limit = 10 }: { limit?: number }) {
  const { data, isPending, isError } = useQuery({
    queryKey: ["bills", "draft", { limit }],
    queryFn: () => listBills({ status: "draft", page: 1, limit }),
  });

  return (
    <section className={card}>
      <div className="flex items-center justify-between border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
        <h2 className="text-sm font-semibold">{screenText("screen.resumeDrafts")}</h2>
        <span className="text-xs text-zinc-500">
          {data ? `${data.total} open` : ""}
        </span>
      </div>

      <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
        {isPending && (
          <div className="px-4 py-6 text-sm text-zinc-500"><Bi k="state.loading" /></div>
        )}
        {isError && (
          <div className="px-4 py-6 text-sm text-red-600">
            {screenText("screen.couldNotLoadDrafts")}
          </div>
        )}
        {data && data.data.length === 0 && (
          <div className="px-4 py-6 text-sm text-zinc-500">
            {screenText("screen.noUnfinishedBillsStartANewTransactionToCreateOne")}
          </div>
        )}
        {data?.data.map((bill) => (
          <Link
            key={bill.id}
            href={`/bills/${bill.id}`}
            className="flex items-center justify-between gap-3 px-4 py-3 transition hover:bg-zinc-50 dark:hover:bg-zinc-800/60"
          >
            <div className="min-w-0">
              <div className="truncate text-sm font-medium">
                {bill.trader.name}
                {bill.trader.marka && (
                  <span className="ml-1 text-xs text-zinc-500">
                    ({bill.trader.marka})
                  </span>
                )}
                <span className="ml-2 text-xs text-zinc-500">
                  {bill.bill_no}
                </span>
              </div>
              <div className="text-xs text-zinc-500">
                {formatDate(bill.bill_date)}
              </div>
            </div>
            <div className="text-right text-sm font-semibold tabular-nums">
              {formatPKR(bill.gross_amount)}
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}
