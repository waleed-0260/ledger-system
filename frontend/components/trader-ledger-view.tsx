"use client";

import { ledgerName } from "@/lib/i18n/bi";
import { biText as screenText } from "@/lib/i18n/bi";
import { useState, type ReactNode } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { getTraderLedger } from "@/lib/api/accounting";
import { formatDate, formatPKR } from "@/lib/format";
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value";
import { Bi } from "@/lib/i18n/bi";
import { JournalEntryModal } from "./journal-entry-modal";
import { Pagination } from "./pagination";
import { FormField, PageHeader, Pill, TableMessage } from "./primitives";
import { btnSecondary, card, cn, input } from "./ui";

const PAGE_SIZE = 25;

export function TraderLedgerView({
  traderId,
  showHeader = true,
}: {
  traderId: string;
  showHeader?: boolean;
}) {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [entryId, setEntryId] = useState<string | null>(null);

  const debounced = useDebouncedValue(search, 300);
  const term = debounced.trim();

  const { data, isPending, isError } = useQuery({
    queryKey: ["trader-ledger", traderId, { from, to, term, page }],
    queryFn: () =>
      getTraderLedger(traderId, {
        from: from || undefined,
        to: to || undefined,
        search: term || undefined,
        page,
        limit: PAGE_SIZE,
      }),
  });

  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="space-y-4">
      {showHeader && (
        <PageHeader
          title={<Bi k="trader.ledger" />}
          description={
            data
              ? `${data.trader.name}${data.trader.marka ? ` (${data.trader.marka})` : ""} · ${data.trader.trader_code}`
              : undefined
          }
        />
      )}

      <section className={`${card} p-4 print:hidden`}>
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
          <FormField label={<Bi k="report.dateFrom" />} htmlFor="ledger-from" className="sm:w-44">
            <input
              id="ledger-from"
              type="date"
              className={input}
              value={from}
              onChange={(e) => {
                setFrom(e.target.value);
                setPage(1);
              }}
            />
          </FormField>
          <FormField label={<Bi k="report.dateTo" />} htmlFor="ledger-to" className="sm:w-44">
            <input
              id="ledger-to"
              type="date"
              className={input}
              value={to}
              onChange={(e) => {
                setTo(e.target.value);
                setPage(1);
              }}
            />
          </FormField>
          <FormField
            label={<Bi k="common.search" />}
            htmlFor="ledger-search"
            className="flex-1"
          >
            <input
              id="ledger-search"
              className={input}
              placeholder={screenText("screen.searchEntryAccountDescriptionOrBill")}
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
            <Bi k="report.print" layout="stacked" />
          </button>
        </div>
      </section>

      {data && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <LedgerStat label={<Bi k="balance.opening" />} value={data.opening_balance} />
          <LedgerStat label={<>{screenText("common.total")} <Bi k="col.debit" /></>} value={data.totals.debit} />
          <LedgerStat label={<>{screenText("common.total")} <Bi k="col.credit" /></>} value={data.totals.credit} />
          <LedgerStat
            label={<Bi k="balance.closing" />}
            value={data.closing_balance}
            hint={data.message}
            negative={data.closing_balance.startsWith("-")}
          />
        </div>
      )}

      <section className={card}>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-zinc-200 text-left text-xs uppercase tracking-wide text-zinc-500 dark:border-zinc-800">
                <th className="px-3 py-2 font-medium"><Bi k="date.title" layout="stacked" /></th>
                <th className="px-3 py-2 font-medium">{screenText("ledgerpage.entry")}</th>
                <th className="px-3 py-2 font-medium">{screenText("billpage.account")}</th>
                <th className="px-3 py-2 font-medium"><Bi k="field.description" layout="stacked" /></th>
                <th className="px-3 py-2 text-right font-medium"><Bi k="col.debit" layout="stacked" /></th>
                <th className="px-3 py-2 text-right font-medium"><Bi k="col.credit" layout="stacked" /></th>
                <th className="px-3 py-2 text-right font-medium"><Bi k="field.balance" layout="stacked" /></th>
                <th className="px-3 py-2 font-medium">{screenText("billpage.title")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {isPending && (
                <TableMessage colSpan={8}><Bi k="state.loading" /></TableMessage>
              )}
              {isError && (
                <TableMessage colSpan={8} tone="danger">
                  {screenText("screen.couldNotLoadLedger")}
                </TableMessage>
              )}
              {data && data.rows.length === 0 && (
                <TableMessage colSpan={8}>
                  <Bi k="state.noRecords" />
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
                  <td className="px-3 py-2">
                    <span className="font-mono text-xs text-zinc-500">
                      {row.account_code}
                    </span>{" "}
                    {ledgerName(row.account_name)}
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

      {showHeader && data && data.rows.length === 0 && (
        <div className="print:hidden">
          <Pill tone="muted">
            {screenText("screen.noPostedEntriesYetConfirmABillToCreateJournalEntries")}
          </Pill>
        </div>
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
  label: ReactNode;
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
