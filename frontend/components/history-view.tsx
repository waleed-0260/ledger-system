"use client";

import { biText as screenText } from "@/lib/i18n/bi";
import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { listHistory } from "@/lib/api/history";
import type { TraderSummary } from "@/lib/api/types";
import { formatPKR } from "@/lib/format";
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value";
import { JournalEntryModal } from "./journal-entry-modal";
import { Pagination } from "./pagination";
import { FormField, PageHeader, TableMessage } from "./primitives";
import { StatusBadge } from "./status-badge";
import { TraderCombobox } from "./trader-combobox";
import { btnGhost, btnSecondary, card, input } from "./ui";

const PAGE_SIZE = 20;

const ACTION_OPTIONS = [
  { value: "", label: "All transaction types" },
  { value: "confirm", label: "Bill confirmed" },
  { value: "void", label: "Bill voided" },
  { value: "cancel", label: "Bill cancelled" },
  { value: "recalculate", label: "Bill recalculated" },
  { value: "post", label: "Journal posted" },
  { value: "reverse", label: "Journal reversed" },
  { value: "create", label: "Created" },
  { value: "update", label: "Updated" },
  { value: "delete", label: "Deleted" },
];

function formatDateTime(value: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleString();
}

export function HistoryView() {
  const [trader, setTrader] = useState<TraderSummary | null>(null);
  const [action, setAction] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [entryId, setEntryId] = useState<string | null>(null);

  const debounced = useDebouncedValue(search, 300);
  const term = debounced.trim();

  const { data, isPending, isError } = useQuery({
    queryKey: [
      "history",
      { traderId: trader?.id ?? null, action, from, to, term, page },
    ],
    queryFn: () =>
      listHistory({
        trader_id: trader?.id,
        action: action || undefined,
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
      <PageHeader
        title={screenText("ledger.txnHistory")}
        description={screenText("screen.readOnlyAuditTrailOfBillsJournalPostingsReversalsAndTra")}
      />

      <section className={`${card} p-4 print:hidden`}>
        <div className="grid gap-3 lg:grid-cols-4">
          <FormField label={screenText("billpage.trader")} className="lg:col-span-2">
            <TraderCombobox
              value={trader}
              onSelect={(selected) => {
                setTrader(selected);
                setPage(1);
              }}
              onClear={() => {
                setTrader(null);
                setPage(1);
              }}
            />
          </FormField>
          <FormField label={screenText("txn.type")} htmlFor="history-action">
            <select
              id="history-action"
              className={input}
              value={action}
              onChange={(e) => {
                setAction(e.target.value);
                setPage(1);
              }}
            >
              {ACTION_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </FormField>
          <FormField label={screenText("common.search")} htmlFor="history-search">
            <input
              id="history-search"
              className={input}
              placeholder={screenText("screen.billNoEntryNoOrTrader")}
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
          </FormField>
          <FormField label={screenText("ledgerpage.from")} htmlFor="history-from">
            <input
              id="history-from"
              type="date"
              className={input}
              value={from}
              onChange={(e) => {
                setFrom(e.target.value);
                setPage(1);
              }}
            />
          </FormField>
          <FormField label={screenText("ledgerpage.to")} htmlFor="history-to">
            <input
              id="history-to"
              type="date"
              className={input}
              value={to}
              onChange={(e) => {
                setTo(e.target.value);
                setPage(1);
              }}
            />
          </FormField>
        </div>
        <div className="mt-3 flex justify-end">
          <button
            type="button"
            className={btnSecondary}
            onClick={() => window.print()}
          >
            {screenText("screen.printHistory")}
          </button>
        </div>
      </section>

      <section className={card}>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-zinc-200 text-left text-xs uppercase tracking-wide text-zinc-500 dark:border-zinc-800">
                <th className="px-3 py-2 font-medium">{screenText("screen.when")}</th>
                <th className="px-3 py-2 font-medium">{screenText("billpage.type")}</th>
                <th className="px-3 py-2 font-medium">{screenText("billpage.trader")}</th>
                <th className="px-3 py-2 font-medium">{screenText("billpage.reference")}</th>
                <th className="px-3 py-2 font-medium">{screenText("field.description")}</th>
                <th className="px-3 py-2 text-right font-medium">{screenText("common.amount")}</th>
                <th className="px-3 py-2 font-medium">{screenText("screen.billStatus")}</th>
                <th className="px-3 py-2 text-right font-medium">{screenText("billpage.actions")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {isPending && (
                <TableMessage colSpan={8}>{screenText("billpage.loadingHistory")}</TableMessage>
              )}
              {isError && (
                <TableMessage colSpan={8} tone="danger">
                  {screenText("screen.couldNotLoadTransactionHistory")}
                </TableMessage>
              )}
              {data && data.data.length === 0 && (
                <TableMessage colSpan={8}>
                  {screenText("screen.noTransactionsMatchTheseFilters")}
                </TableMessage>
              )}
              {data?.data.map((row) => {
                const amount = row.net_amount ?? row.gross_amount;
                return (
                  <tr key={row.id}>
                    <td className="whitespace-nowrap px-3 py-2 text-zinc-600 dark:text-zinc-300">
                      {formatDateTime(row.created_at)}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 font-medium">
                      {row.transaction_type}
                    </td>
                    <td className="px-3 py-2">
                      {row.trader_name ?? (
                        <span className="text-zinc-400">-</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2">
                      {row.bill_id ? (
                        <Link
                          href={`/bills/${row.bill_id}`}
                          className="font-mono text-xs text-emerald-700 hover:underline dark:text-emerald-400"
                        >
                          {row.reference}
                        </Link>
                      ) : (
                        <span className="font-mono text-xs text-zinc-500">
                          {row.reference}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-zinc-600 dark:text-zinc-300">
                      {row.description ?? "-"}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {amount ? formatPKR(amount) : "-"}
                    </td>
                    <td className="px-3 py-2">
                      {row.bill_status ? (
                        <StatusBadge status={row.bill_status} />
                      ) : (
                        <span className="text-zinc-400">-</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-right">
                      {row.bill_id && (
                        <Link
                          href={`/bills/${row.bill_id}`}
                          className={btnGhost}
                        >
                          {screenText("billpage.title")}
                        </Link>
                      )}
                      {row.journal_entry_id && (
                        <button
                          type="button"
                          className={btnGhost}
                          onClick={() => setEntryId(row.journal_entry_id)}
                        >
                          {screenText("ledgerpage.entry")}
                        </button>
                      )}
                      {!row.bill_id && !row.journal_entry_id && (
                        <span className="text-zinc-400">-</span>
                      )}
                    </td>
                  </tr>
                );
              })}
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

      <JournalEntryModal entryId={entryId} onClose={() => setEntryId(null)} />
    </div>
  );
}
