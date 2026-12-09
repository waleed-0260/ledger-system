"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getTraderLedger } from "@/lib/api/accounting";
import { formatDate, formatPKR } from "@/lib/format";
import { FormField, PageHeader, TableMessage } from "./primitives";
import { card, input } from "./ui";

export function TraderLedgerView({ traderId }: { traderId: string }) {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  const { data, isPending, isError } = useQuery({
    queryKey: ["trader-ledger", traderId, { from, to }],
    queryFn: () =>
      getTraderLedger(traderId, {
        from: from || undefined,
        to: to || undefined,
      }),
  });

  return (
    <div className="space-y-4">
      <PageHeader
        title="Trader ledger"
        description={
          data ? `${data.trader.name} · ${data.trader.trader_code}` : undefined
        }
      />

      <section className={`${card} p-4`}>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <FormField label="From" htmlFor="ledger-from" className="sm:w-48">
            <input
              id="ledger-from"
              type="date"
              className={input}
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            />
          </FormField>
          <FormField label="To" htmlFor="ledger-to" className="sm:w-48">
            <input
              id="ledger-to"
              type="date"
              className={input}
              value={to}
              onChange={(e) => setTo(e.target.value)}
            />
          </FormField>
        </div>
      </section>

      <section className={card}>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-zinc-200 text-left text-xs uppercase tracking-wide text-zinc-500 dark:border-zinc-800">
                <th className="px-3 py-2 font-medium">Date</th>
                <th className="px-3 py-2 font-medium">Entry</th>
                <th className="px-3 py-2 font-medium">Account</th>
                <th className="px-3 py-2 font-medium">Description</th>
                <th className="px-3 py-2 text-right font-medium">Debit</th>
                <th className="px-3 py-2 text-right font-medium">Credit</th>
                <th className="px-3 py-2 text-right font-medium">Balance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {isPending && (
                <TableMessage colSpan={7}>Loading ledger...</TableMessage>
              )}
              {isError && (
                <TableMessage colSpan={7} tone="danger">
                  Could not load ledger.
                </TableMessage>
              )}
              {data && data.rows.length === 0 && (
                <TableMessage colSpan={7}>
                  No ledger entries in this range.
                </TableMessage>
              )}
              {data?.rows.map((row) => (
                <tr key={row.line_id}>
                  <td className="whitespace-nowrap px-3 py-2">
                    {formatDate(row.entry_date)}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 font-mono text-xs text-zinc-500">
                    {row.entry_no}
                  </td>
                  <td className="px-3 py-2">
                    <span className="font-mono text-xs text-zinc-500">
                      {row.account_code}
                    </span>{" "}
                    {row.account_name}
                  </td>
                  <td className="px-3 py-2 text-zinc-600 dark:text-zinc-300">
                    {row.description ?? "-"}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {formatPKR(row.debit)}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {formatPKR(row.credit)}
                  </td>
                  <td className="px-3 py-2 text-right font-medium tabular-nums">
                    {formatPKR(row.running_balance)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {data && (
        <section className={`${card} p-5`}>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="text-xs uppercase tracking-wide text-zinc-500">
                Closing balance
              </div>
              <div
                className={
                  "text-2xl font-semibold tabular-nums " +
                  (data.closing_balance.startsWith("-") ? "text-red-600" : "")
                }
              >
                {formatPKR(data.closing_balance)}
              </div>
            </div>
            <div className="text-sm font-medium text-zinc-600 dark:text-zinc-300">
              {data.message}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
