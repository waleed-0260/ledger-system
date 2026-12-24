"use client";

import { biText as screenText } from "@/lib/i18n/bi";
import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { listDues } from "@/lib/api/dues";
import type { DueStatusFilter } from "@/lib/api/dues";
import type {
  BillDirection,
  BillDueRow,
  DueStatus,
  TraderSummary,
} from "@/lib/api/types";
import { formatDate, formatPKR } from "@/lib/format";
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value";
import { Pagination } from "./pagination";
import { FormField, PageHeader, Pill, TableMessage } from "./primitives";
import { RecordPaymentModal } from "./record-payment-modal";
import { TraderCombobox } from "./trader-combobox";
import { btnGhost, btnSecondary, card, input } from "./ui";

const PAGE_SIZE = 20;

const SHOW_OVERDUE_FILTER = true;

const DUE_STATUS: Record<
  DueStatus,
  { label: string; tone: "success" | "muted" | "danger" | "warning" }
> = {
  open: { label: "Unpaid", tone: "warning" },
  partial: { label: "Partially paid", tone: "warning" },
  settled: { label: "Fully paid", tone: "success" },
  overdue: { label: "Overdue", tone: "danger" },
  void: { label: "Void", tone: "muted" },
};

const DIRECTION_LABEL: Record<BillDirection, string> = {
  payable_to_trader: "Payable",
  receivable_from_trader: "Receivable",
};

export function DuesView() {
  const [trader, setTrader] = useState<TraderSummary | null>(null);
  const [direction, setDirection] = useState<"" | BillDirection>("");
  const [status, setStatus] = useState<"" | DueStatusFilter>("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [paying, setPaying] = useState<BillDueRow | null>(null);

  const debounced = useDebouncedValue(search, 300);
  const term = debounced.trim();

  const { data, isPending, isError } = useQuery({
    queryKey: [
      "dues",
      {
        traderId: trader?.id ?? null,
        direction,
        status,
        from,
        to,
        term,
        page,
      },
    ],
    queryFn: () =>
      listDues({
        trader_id: trader?.id,
        direction: direction || undefined,
        status: status || undefined,
        from: from || undefined,
        to: to || undefined,
        search: term || undefined,
        page,
        limit: PAGE_SIZE,
      }),
  });

  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const summary = data?.summary;

  return (
    <div className="space-y-4">
      <PageHeader
        title={screenText("screen.creditPayableRecord")}
        description={screenText("screen.outstandingBalancesPerConfirmedBillWithPaidAndRemaining")}
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <SummaryStat
          label={screenText("screen.outstandingPayable")}
          value={summary?.payable ?? "0.00"}
          hint={`${summary?.payable_count ?? 0} item(s)`}
        />
        <SummaryStat
          label={screenText("screen.outstandingReceivable")}
          value={summary?.receivable ?? "0.00"}
          hint={`${summary?.receivable_count ?? 0} item(s)`}
        />
        <SummaryStat
          label={screenText("screen.payableItems")}
          value={String(summary?.payable_count ?? 0)}
          hint={screenText("screen.filteredOpenBills")}
          raw
        />
        <SummaryStat
          label={screenText("screen.receivableItems")}
          value={String(summary?.receivable_count ?? 0)}
          hint={screenText("screen.filteredOpenBills")}
          raw
        />
      </div>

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
          <FormField label={screenText("billpage.direction")} htmlFor="dues-direction">
            <select
              id="dues-direction"
              className={input}
              value={direction}
              onChange={(e) => {
                setDirection(e.target.value as "" | BillDirection);
                setPage(1);
              }}
            >
              <option value="">{screenText("screen.allDirections")}</option>
              <option value="payable_to_trader">{screenText("screen.payableToTrader")}</option>
              <option value="receivable_from_trader">
                {screenText("screen.receivableFromTrader")}
              </option>
            </select>
          </FormField>
          <FormField label={screenText("billpage.status")} htmlFor="dues-status">
            <select
              id="dues-status"
              className={input}
              value={status}
              onChange={(e) => {
                setStatus(e.target.value as "" | DueStatusFilter);
                setPage(1);
              }}
            >
              <option value="">{screenText("screen.allStatuses")}</option>
              <option value="open">{screenText("billpage.unpaid")}</option>
              <option value="partial">{screenText("billpage.partiallyPaid")}</option>
              <option value="settled">{screenText("billpage.fullyPaid")}</option>
              {SHOW_OVERDUE_FILTER && <option value="overdue">{screenText("screen.overdue")}</option>}
              <option value="void">{screenText("status.void")}</option>
            </select>
          </FormField>
          <FormField label={screenText("ledgerpage.from")} htmlFor="dues-from">
            <input
              id="dues-from"
              type="date"
              className={input}
              value={from}
              onChange={(e) => {
                setFrom(e.target.value);
                setPage(1);
              }}
            />
          </FormField>
          <FormField label={screenText("ledgerpage.to")} htmlFor="dues-to">
            <input
              id="dues-to"
              type="date"
              className={input}
              value={to}
              onChange={(e) => {
                setTo(e.target.value);
                setPage(1);
              }}
            />
          </FormField>
          <FormField label={screenText("common.search")} htmlFor="dues-search" className="lg:col-span-2">
            <input
              id="dues-search"
              className={input}
              placeholder={screenText("screen.searchBillNumberTraderNameOrCode")}
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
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
            {screenText("report.print")}
          </button>
        </div>
      </section>

      <section className={card}>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-zinc-200 text-left text-xs uppercase tracking-wide text-zinc-500 dark:border-zinc-800">
                <th className="px-3 py-2 font-medium">{screenText("billpage.trader")}</th>
                <th className="px-3 py-2 font-medium">{screenText("billpage.title")}</th>
                <th className="px-3 py-2 font-medium">{screenText("bill.date")}</th>
                <th className="px-3 py-2 font-medium">{screenText("billpage.direction")}</th>
                <th className="px-3 py-2 text-right font-medium">{screenText("billpage.gross")}</th>
                <th className="px-3 py-2 text-right font-medium">{screenText("billpage.deductions")}</th>
                <th className="px-3 py-2 text-right font-medium">{screenText("billpage.net")}</th>
                <th className="px-3 py-2 text-right font-medium">{screenText("billpage.paid")}</th>
                <th className="px-3 py-2 text-right font-medium">{screenText("billpage.outstanding")}</th>
                <th className="px-3 py-2 font-medium">{screenText("billpage.status")}</th>
                <th className="px-3 py-2 text-right font-medium">{screenText("billpage.actions")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {isPending && (
                <TableMessage colSpan={11}>{screenText("screen.loadingDues")}</TableMessage>
              )}
              {isError && (
                <TableMessage colSpan={11} tone="danger">
                  {screenText("screen.couldNotLoadTheCreditPayableRecord")}
                </TableMessage>
              )}
              {data && data.data.length === 0 && (
                <TableMessage colSpan={11}>
                  {screenText("screen.noDuesMatchTheseFilters")}
                </TableMessage>
              )}
              {data?.data.map((row) => {
                const meta = DUE_STATUS[row.status_label];
                return (
                  <tr key={row.id}>
                    <td className="px-3 py-2">
                      <div className="font-medium" data-print-verbatim>{row.trader_name}</div>
                      <div className="font-mono text-xs text-zinc-500">
                        {row.trader_code}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2">
                      <Link
                        href={`/bills/${row.bill_id}`}
                        className="font-mono text-xs text-emerald-700 hover:underline dark:text-emerald-400"
                      >
                        {row.bill_no}
                      </Link>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2">
                      {formatDate(row.bill_date)}
                    </td>
                    <td className="px-3 py-2">
                      {DIRECTION_LABEL[row.direction]}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {formatPKR(row.gross_amount)}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {formatPKR(row.total_deductions)}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {formatPKR(row.net_amount)}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {formatPKR(row.paid_amount)}
                    </td>
                    <td className="px-3 py-2 text-right font-semibold tabular-nums">
                      {formatPKR(row.outstanding_amount)}
                    </td>
                    <td className="px-3 py-2">
                      <Pill tone={meta.tone}>{meta.label}</Pill>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-right">
                      {(row.status === "open" || row.status === "partial") && (
                        <button
                          type="button"
                          className={btnGhost}
                          onClick={() => setPaying(row)}
                        >
                          {screenText("billpage.recordPayment")}
                        </button>
                      )}
                      <Link
                        href={`/traders/${row.trader_id}/ledger`}
                        className={btnGhost}
                      >
                        {screenText("ledger.title")}
                      </Link>
                      <Link href={`/bills/${row.bill_id}`} className={btnGhost}>
                        {screenText("billpage.title")}
                      </Link>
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

      {paying && (
        <RecordPaymentModal
          open={Boolean(paying)}
          billId={paying.bill_id}
          billNo={paying.bill_no}
          outstanding={paying.outstanding_amount}
          onClose={() => setPaying(null)}
        />
      )}

      <p className="text-xs text-zinc-500">
        Paid and outstanding amounts update as payments are recorded. Payments
        are cash only; reverse a wrong payment from the bill&apos;s Payments tab.
      </p>
    </div>
  );
}

function SummaryStat({
  label,
  value,
  hint,
  raw,
}: {
  label: string;
  value: string;
  hint: string;
  raw?: boolean;
}) {
  return (
    <div className={`${card} p-4`}>
      <div className="text-xs uppercase tracking-wide text-zinc-500">
        {label}
      </div>
      <div className="mt-1 text-xl font-semibold tabular-nums">
        {raw ? value : formatPKR(value)}
      </div>
      <div className="mt-1 text-xs text-zinc-500">{hint}</div>
    </div>
  );
}
