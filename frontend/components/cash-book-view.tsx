"use client";

import { biText as screenText } from "@/lib/i18n/bi";
import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { getCashBook } from "@/lib/api/cashbook";
import type {
  CashBookDailyResponse,
  CashBookLinesResponse,
  CashBookView as CashBookViewMode,
} from "@/lib/api/types";
import { formatDate, formatPKR } from "@/lib/format";
import { JournalEntryModal } from "./journal-entry-modal";
import { Pagination } from "./pagination";
import { FormField, PageHeader, TableMessage } from "./primitives";
import { btnGhost, btnSecondary, card, cn, input } from "./ui";

const LINE_PAGE_SIZE = 50;

const DIRECTION_LABEL = {
  payable_to_trader: "Paid to trader",
  receivable_from_trader: "Received from trader",
} as const;

function isZero(value: string): boolean {
  return Number(value) === 0;
}

function toneIn(value: string): string {
  return isZero(value)
    ? "text-zinc-400"
    : "text-emerald-700 dark:text-emerald-400";
}

function toneOut(value: string): string {
  return isZero(value) ? "text-zinc-400" : "text-red-600 dark:text-red-400";
}

export function CashBookView() {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [view, setView] = useState<CashBookViewMode>("daily");
  const [page, setPage] = useState(1);
  const [entryId, setEntryId] = useState<string | null>(null);

  const { data, isPending, isError } = useQuery({
    queryKey: ["cash-book", { from, to, view, page }],
    queryFn: () =>
      getCashBook({
        from: from || undefined,
        to: to || undefined,
        view,
        page,
        limit: LINE_PAGE_SIZE,
      }),
  });

  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / LINE_PAGE_SIZE));

  const daily = data && data.view === "daily" ? data : null;
  const lines = data && data.view === "lines" ? data : null;

  return (
    <div className="space-y-4">
      <PageHeader
        title={screenText("ledger.cashBook")}
        description={screenText("screen.cashMovingInAndOutOfTheBusinessFromPostedJournalEntries")}
      />

      <section className={`${card} p-4 print:hidden`}>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <FormField label={screenText("ledgerpage.from")} htmlFor="cash-from">
            <input
              id="cash-from"
              type="date"
              className={input}
              value={from}
              onChange={(e) => {
                setFrom(e.target.value);
                setPage(1);
              }}
            />
          </FormField>
          <FormField label={screenText("ledgerpage.to")} htmlFor="cash-to">
            <input
              id="cash-to"
              type="date"
              className={input}
              value={to}
              onChange={(e) => {
                setTo(e.target.value);
                setPage(1);
              }}
            />
          </FormField>
          <FormField label={screenText("screen.view")}>
            <div className="inline-flex rounded-md border border-zinc-300 p-0.5 dark:border-zinc-700">
              {(
                [
                  { value: "daily", label: "Daily totals" },
                  { value: "lines", label: "All lines" },
                ] as const
              ).map((option) => (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => {
                    setView(option.value);
                    setPage(1);
                  }}
                  className={cn(
                    "rounded px-3 py-1.5 text-sm font-medium transition",
                    view === option.value
                      ? "bg-emerald-600 text-white"
                      : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
                  )}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </FormField>
          <div className="flex items-end justify-end">
            <button
              type="button"
              className={btnSecondary}
              onClick={() => window.print()}
            >
              {screenText("report.print")}
            </button>
          </div>
        </div>
      </section>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label={screenText("balance.opening")} value={data?.opening_balance ?? "0.00"} />
        <Stat label={screenText("screen.cashIn")} value={data?.totals.cash_in ?? "0.00"} />
        <Stat label={screenText("screen.cashOut")} value={data?.totals.cash_out ?? "0.00"} />
        <Stat
          label={screenText("balance.closing")}
          value={data?.closing_balance ?? "0.00"}
          emphasis
        />
      </div>

      <section className={card}>
        {isPending && (
          <p className="p-6 text-sm text-zinc-500">{screenText("screen.loadingCashBook")}</p>
        )}
        {isError && (
          <p className="p-6 text-sm text-red-600">
            {screenText("screen.couldNotLoadTheCashBook")}
          </p>
        )}

        {daily && <DailyTable data={daily} />}
        {lines && (
          <>
            <LinesTable data={lines} onEntry={setEntryId} />
            <div className="px-4 pb-4">
              <Pagination
                page={page}
                totalPages={totalPages}
                total={total}
                onPageChange={setPage}
              />
            </div>
          </>
        )}
      </section>

      <p className="text-xs text-zinc-500">
        The running balance follows posted journal entries on cash (account
        1000). Reversals appear as their own lines, so history is never rewritten.
      </p>

      <JournalEntryModal entryId={entryId} onClose={() => setEntryId(null)} />
    </div>
  );
}

function Stat({
  label: statLabel,
  value,
  emphasis,
}: {
  label: string;
  value: string;
  emphasis?: boolean;
}) {
  return (
    <div className={`${card} p-4`}>
      <div className="text-xs uppercase tracking-wide text-zinc-500">
        {statLabel}
      </div>
      <div
        className={cn(
          "mt-1 tabular-nums",
          emphasis ? "text-xl font-semibold" : "text-lg font-medium"
        )}
      >
        {formatPKR(value)}
      </div>
    </div>
  );
}

function DailyTable({ data }: { data: CashBookDailyResponse }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-zinc-200 text-left text-xs uppercase tracking-wide text-zinc-500 dark:border-zinc-800">
            <th className="px-3 py-2 font-medium">{screenText("date.title")}</th>
            <th className="px-3 py-2 text-right font-medium">{screenText("screen.cashIn")}</th>
            <th className="px-3 py-2 text-right font-medium">{screenText("screen.cashOut")}</th>
            <th className="px-3 py-2 text-right font-medium">{screenText("screen.netMovement")}</th>
            <th className="px-3 py-2 text-right font-medium">
              {screenText("balance.closing")}
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
          {data.rows.length === 0 && (
            <TableMessage colSpan={5}>
              {screenText("screen.noCashMovementsInThisRange")}
            </TableMessage>
          )}
          {data.rows.map((row) => (
            <tr key={row.entry_date}>
              <td className="whitespace-nowrap px-3 py-2">
                {formatDate(row.entry_date)}
              </td>
              <td
                className={cn(
                  "px-3 py-2 text-right tabular-nums",
                  toneIn(row.cash_in)
                )}
              >
                {formatPKR(row.cash_in)}
              </td>
              <td
                className={cn(
                  "px-3 py-2 text-right tabular-nums",
                  toneOut(row.cash_out)
                )}
              >
                {formatPKR(row.cash_out)}
              </td>
              <td className="px-3 py-2 text-right tabular-nums">
                {formatPKR(row.net_movement)}
              </td>
              <td className="px-3 py-2 text-right font-semibold tabular-nums">
                {formatPKR(row.closing_balance)}
              </td>
            </tr>
          ))}
        </tbody>
        {data.rows.length > 0 && (
          <tfoot>
            <tr className="border-t-2 border-zinc-300 font-semibold dark:border-zinc-700">
              <td className="px-3 py-2">{screenText("screen.totals")}</td>
              <td className="px-3 py-2 text-right tabular-nums text-emerald-700 dark:text-emerald-400">
                {formatPKR(data.totals.cash_in)}
              </td>
              <td className="px-3 py-2 text-right tabular-nums text-red-600 dark:text-red-400">
                {formatPKR(data.totals.cash_out)}
              </td>
              <td className="px-3 py-2" />
              <td className="px-3 py-2 text-right tabular-nums">
                {formatPKR(data.closing_balance)}
              </td>
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}

function LinesTable({
  data,
  onEntry,
}: {
  data: CashBookLinesResponse;
  onEntry: (entryId: string) => void;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-zinc-200 text-left text-xs uppercase tracking-wide text-zinc-500 dark:border-zinc-800">
            <th className="px-3 py-2 font-medium">{screenText("date.title")}</th>
            <th className="px-3 py-2 font-medium">{screenText("ledgerpage.entry")}</th>
            <th className="px-3 py-2 font-medium">{screenText("billpage.trader")}</th>
            <th className="px-3 py-2 font-medium">Details</th>
            <th className="px-3 py-2 text-right font-medium">{screenText("screen.cashIn")}</th>
            <th className="px-3 py-2 text-right font-medium">{screenText("screen.cashOut")}</th>
            <th className="px-3 py-2 text-right font-medium">{screenText("field.balance")}</th>
            <th className="px-3 py-2 text-right font-medium">{screenText("billpage.actions")}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
          {data.rows.length === 0 && (
            <TableMessage colSpan={8}>
              {screenText("screen.noCashMovementsInThisRange")}
            </TableMessage>
          )}
          {data.rows.map((row) => (
            <tr key={row.line_id}>
              <td className="whitespace-nowrap px-3 py-2">
                {formatDate(row.entry_date)}
              </td>
              <td className="whitespace-nowrap px-3 py-2">
                <div className="font-mono text-xs">{row.entry_no}</div>
                {row.payment_no && (
                  <div className="font-mono text-xs text-zinc-500">
                    {row.payment_no}
                  </div>
                )}
              </td>
              <td className="px-3 py-2">
                <div data-print-verbatim>{row.trader_name ?? "-"}</div>
                {row.direction && (
                  <div className="text-xs text-zinc-500">
                    {DIRECTION_LABEL[row.direction]}
                  </div>
                )}
              </td>
              <td className="px-3 py-2 text-zinc-500">
                {row.reference || row.description || "-"}
                {row.bill_id && (
                  <Link
                    href={`/bills/${row.bill_id}`}
                    className="ml-2 text-xs font-medium text-emerald-700 hover:underline dark:text-emerald-400"
                  >
                    {screenText("billpage.title")}
                  </Link>
                )}
              </td>
              <td
                className={cn(
                  "whitespace-nowrap px-3 py-2 text-right tabular-nums",
                  toneIn(row.cash_in)
                )}
              >
                {isZero(row.cash_in) ? "-" : formatPKR(row.cash_in)}
              </td>
              <td
                className={cn(
                  "whitespace-nowrap px-3 py-2 text-right tabular-nums",
                  toneOut(row.cash_out)
                )}
              >
                {isZero(row.cash_out) ? "-" : formatPKR(row.cash_out)}
              </td>
              <td className="whitespace-nowrap px-3 py-2 text-right font-semibold tabular-nums">
                {formatPKR(row.running_balance)}
              </td>
              <td className="whitespace-nowrap px-3 py-2 text-right">
                <button
                  type="button"
                  className={btnGhost}
                  onClick={() => onEntry(row.entry_id)}
                >
                  {screenText("screen.viewEntry")}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
