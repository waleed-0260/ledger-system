"use client";

import { ledgerName } from "@/lib/i18n/bi";
import { biText as screenText } from "@/lib/i18n/bi";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getTrialBalance } from "@/lib/api/accounting";
import { formatPKR } from "@/lib/format";
import { FormField, PageHeader, Pill, TableMessage } from "./primitives";
import { card, input } from "./ui";

export function TrialBalanceView() {
  const [asOf, setAsOf] = useState("");

  const { data, isPending, isError } = useQuery({
    queryKey: ["trial-balance", { asOf }],
    queryFn: () => getTrialBalance(asOf || undefined),
  });

  return (
    <div className="space-y-4">
      <PageHeader
        title={screenText("navx.trialBalance")}
        description={screenText("screen.totalDebitsAndCreditsPerAccountDebitsMustEqualCredits")}
      />

      <section className={`${card} p-4`}>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <FormField label={screenText("screen.asOf")} htmlFor="tb-asof" className="sm:w-48">
            <input
              id="tb-asof"
              type="date"
              className={input}
              value={asOf}
              onChange={(e) => setAsOf(e.target.value)}
            />
          </FormField>
          {data && (
            <Pill tone={data.balanced ? "success" : "danger"} size="md">
              {data.balanced ? "حساب برابر" : "حساب میں فرق"}
            </Pill>
          )}
        </div>
      </section>

      <section className={card}>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-zinc-200 text-left text-xs uppercase tracking-wide text-zinc-500 dark:border-zinc-800">
                <th className="px-3 py-2 font-medium">{screenText("screen.code")}</th>
                <th className="px-3 py-2 font-medium">{screenText("billpage.account")}</th>
                <th className="px-3 py-2 font-medium">{screenText("billpage.type")}</th>
                <th className="px-3 py-2 text-right font-medium">{screenText("col.debit")}</th>
                <th className="px-3 py-2 text-right font-medium">{screenText("col.credit")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {isPending && (
                <TableMessage colSpan={5}>{screenText("screen.loadingTrialBalance")}</TableMessage>
              )}
              {isError && (
                <TableMessage colSpan={5} tone="danger">
                  {screenText("screen.couldNotLoadTrialBalance")}
                </TableMessage>
              )}
              {data?.rows.map((row) => (
                <tr key={row.account_id}>
                  <td className="whitespace-nowrap px-3 py-2 font-mono text-xs text-zinc-500">
                    {row.account_code}
                  </td>
                  <td className="px-3 py-2 font-medium">{ledgerName(row.account_name)}</td>
                  <td className="px-3 py-2 capitalize text-zinc-600 dark:text-zinc-300">
                    {row.account_type}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {formatPKR(row.total_debit)}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {formatPKR(row.total_credit)}
                  </td>
                </tr>
              ))}
            </tbody>
            {data && (
              <tfoot>
                <tr className="border-t-2 border-zinc-300 font-semibold dark:border-zinc-700">
                  <td className="px-3 py-2" colSpan={3}>
                    {screenText("screen.totals")}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {formatPKR(data.totals.debit)}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {formatPKR(data.totals.credit)}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </section>
    </div>
  );
}
