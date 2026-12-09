"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { getAccountLedger } from "@/lib/api/accounting";
import { listAccounts } from "@/lib/api/deductions";
import { formatDate, formatPKR } from "@/lib/format";
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value";
import { JournalEntryModal } from "./journal-entry-modal";
import { Pagination } from "./pagination";
import { FormField, PageHeader, TableMessage } from "./primitives";
import { btnSecondary, card, cn, input } from "./ui";

const PAGE_SIZE = 25;

export function GeneralLedgerView() {
  const [accountId, setAccountId] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [entryId, setEntryId] = useState<string | null>(null);

  const debounced = useDebouncedValue(search, 300);
  const term = debounced.trim();

  const { data: accounts } = useQuery({
    queryKey: ["accounts"],
    queryFn: listAccounts,
  });

  const defaultAccountId =
    accounts?.find((account) => account.code === "1000")?.id ??
    accounts?.[0]?.id ??
    "";
  const selectedAccountId = accountId || defaultAccountId;

  const { data, isPending, isError } = useQuery({
    queryKey: ["general-ledger", selectedAccountId, { from, to, term, page }],
    queryFn: () =>
      getAccountLedger(selectedAccountId, {
        from: from || undefined,
        to: to || undefined,
        search: term || undefined,
        page,
        limit: PAGE_SIZE,
      }),
    enabled: Boolean(selectedAccountId),
  });

  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="space-y-4">
      <PageHeader
        title="General account book"
        description="Every posted journal line for one account, with an opening and closing balance."
      />

      <section className={`${card} p-4 print:hidden`}>
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
          <FormField
            label="Account"
            htmlFor="gl-account"
            className="lg:w-72"
          >
            <select
              id="gl-account"
              className={input}
              value={selectedAccountId}
              onChange={(e) => {
                setAccountId(e.target.value);
                setPage(1);
              }}
            >
              <option value="" disabled>
                Select account...
              </option>
              {accounts?.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.code} · {account.name}
                </option>
              ))}
            </select>
          </FormField>
          <FormField label="From" htmlFor="gl-from" className="sm:w-44">
            <input
              id="gl-from"
              type="date"
              className={input}
              value={from}
              onChange={(e) => {
                setFrom(e.target.value);
                setPage(1);
              }}
            />
          </FormField>
          <FormField label="To" htmlFor="gl-to" className="sm:w-44">
            <input
              id="gl-to"
              type="date"
              className={input}
              value={to}
              onChange={(e) => {
                setTo(e.target.value);
                setPage(1);
              }}
            />
          </FormField>
          <FormField label="Search" htmlFor="gl-search" className="flex-1">
            <input
              id="gl-search"
              className={input}
              placeholder="Search entry, description or bill..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
          </FormField>
          <button
            type="button"
            className={btnSecondary}
            onClick={() => window.print()}
          >
            Print
          </button>
        </div>
      </section>

      {!selectedAccountId && (
        <div className={`${card} p-6 text-sm text-zinc-500`}>
          Select an account to view its book.
        </div>
      )}

      {data && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <LedgerStat label="Opening balance" value={data.opening_balance} />
          <LedgerStat label="Total debit" value={data.totals.debit} />
          <LedgerStat label="Total credit" value={data.totals.credit} />
          <LedgerStat
            label="Closing balance"
            value={data.closing_balance}
            hint={data.message}
            negative={data.closing_balance.startsWith("-")}
          />
        </div>
      )}

      {selectedAccountId && (
        <section className={card}>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-zinc-200 text-left text-xs uppercase tracking-wide text-zinc-500 dark:border-zinc-800">
                  <th className="px-3 py-2 font-medium">Date</th>
                  <th className="px-3 py-2 font-medium">Entry</th>
                  <th className="px-3 py-2 font-medium">Description</th>
                  <th className="px-3 py-2 text-right font-medium">Debit</th>
                  <th className="px-3 py-2 text-right font-medium">Credit</th>
                  <th className="px-3 py-2 text-right font-medium">Balance</th>
                  <th className="px-3 py-2 font-medium">Bill</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {isPending && (
                  <TableMessage colSpan={7}>Loading book...</TableMessage>
                )}
                {isError && (
                  <TableMessage colSpan={7} tone="danger">
                    Could not load the account book.
                  </TableMessage>
                )}
                {data && data.rows.length === 0 && (
                  <TableMessage colSpan={7}>
                    No journal entries for this account in the selected range.
                  </TableMessage>
                )}
                {data?.rows.map((row) => (
                  <tr key={row.line_id}>
                    <td className="whitespace-nowrap px-3 py-2">
                      {formatDate(row.entry_date)}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2">
                      <button
                        type="button"
                        onClick={() => setEntryId(row.entry_id)}
                        className="font-mono text-xs text-emerald-700 hover:underline dark:text-emerald-400"
                      >
                        {row.entry_no}
                      </button>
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
                      {formatPKR(row.running_debit_minus_credit)}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2">
                      {row.bill_id ? (
                        <Link
                          href={`/bills/${row.bill_id}`}
                          className="font-mono text-xs text-emerald-700 hover:underline dark:text-emerald-400"
                        >
                          {row.bill_no ?? "Bill"}
                        </Link>
                      ) : (
                        <span className="text-zinc-400">-</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {data && (
            <div className="px-4 pb-4">
              <Pagination
                page={page}
                totalPages={totalPages}
                total={total}
                onPageChange={setPage}
              />
            </div>
          )}
        </section>
      )}

      <JournalEntryModal entryId={entryId} onClose={() => setEntryId(null)} />
    </div>
  );
}

function LedgerStat({
  label,
  value,
  hint,
  negative,
}: {
  label: string;
  value: string;
  hint?: string;
  negative?: boolean;
}) {
  return (
    <div className={`${card} p-4`}>
      <div className="text-xs uppercase tracking-wide text-zinc-500">
        {label}
      </div>
      <div
        className={cn(
          "mt-1 text-xl font-semibold tabular-nums",
          negative && "text-red-600 dark:text-red-400"
        )}
      >
        {formatPKR(value)}
      </div>
      {hint && <div className="mt-1 text-xs text-zinc-500">{hint}</div>}
    </div>
  );
}
