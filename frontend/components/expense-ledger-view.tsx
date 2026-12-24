"use client";

import { biText as screenText } from "@/lib/i18n/bi";
import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createManualExpense,
  getDailyExpenseSummary,
  listExpenseEntries,
} from "@/lib/api/expenses";
import { formatDate, formatPKR } from "@/lib/format";
import { btnPrimary, btnSecondary, card, input } from "./ui";
import { FormField, PageHeader, TableMessage } from "./primitives";
import { Pagination } from "./pagination";

const PAGE_SIZE = 20;
type ExpenseCategoryCode =
  | "commission"
  | "munshiana"
  | "mazdoori"
  | "laaga"
  | "local_kiraaya";

export function ExpenseLedgerView() {
  const queryClient = useQueryClient();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const [filterCategoryCode, setFilterCategoryCode] = useState<"all" | ExpenseCategoryCode>("all");
  const [entryDate, setEntryDate] = useState("");
  const [categoryCode, setCategoryCode] = useState<ExpenseCategoryCode>("commission");
  const [amount, setAmount] = useState("");
  const [paidTo, setPaidTo] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<"cash" | "bank">("cash");
  const [notes, setNotes] = useState("");

  const summary = useQuery({
    queryKey: ["expense-summary", from, to],
    queryFn: () => getDailyExpenseSummary({ from: from || undefined, to: to || undefined }),
  });
  const entries = useQuery({
    queryKey: ["expense-entries", from, to, filterCategoryCode, page],
    queryFn: () =>
      listExpenseEntries({
        from: from || undefined,
        to: to || undefined,
        category_code: filterCategoryCode === "all" ? undefined : filterCategoryCode,
        page,
        limit: PAGE_SIZE,
      }),
  });

  const createManual = useMutation({
    mutationFn: createManualExpense,
    onSuccess: () => {
      setAmount("");
      setPaidTo("");
      setNotes("");
      queryClient.invalidateQueries({ queryKey: ["expense-summary"] });
      queryClient.invalidateQueries({ queryKey: ["expense-entries"] });
    },
  });

  const daily = new Map<string, Record<string, string>>();
  for (const row of summary.data?.rows ?? []) {
    const record = daily.get(row.entry_date) ?? {};
    record[row.category_code] = row.amount;
    daily.set(row.entry_date, record);
  }

  const exportCsv = () => {
    const lines = ["date,category,amount,bill_id,source_type"];
    for (const row of entries.data?.rows ?? []) {
      lines.push(
        [row.entry_date, row.category_name_en, row.amount, row.bill_id ?? "", row.source_type]
          .map((value) => `"${String(value).replace(/"/g, '""')}"`)
          .join(",")
      );
    }
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "expense-ledger.csv";
    link.click();
    URL.revokeObjectURL(url);
  };

  const totalPages = Math.max(1, Math.ceil((entries.data?.total ?? 0) / PAGE_SIZE));

  return (
    <div className="space-y-4" dir="ltr">
      <PageHeader title="Expense ledger / خرچ کھاتہ" description={screenText("screen.dateWiseExpensesAndBillCharges")} />

      <section className={`${card} p-4 print:hidden`}>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <FormField label={screenText("ledgerpage.from")} htmlFor="expense-from">
            <input id="expense-from" type="date" className={input} value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} />
          </FormField>
          <FormField label={screenText("ledgerpage.to")} htmlFor="expense-to">
            <input id="expense-to" type="date" className={input} value={to} onChange={(e) => { setTo(e.target.value); setPage(1); }} />
          </FormField>
          <FormField label={screenText("screen.filterLedgerCategory")} htmlFor="expense-filter-category">
            <select
              id="expense-filter-category"
              className={input}
              value={filterCategoryCode}
              onChange={(event) => {
                setFilterCategoryCode(event.target.value as "all" | ExpenseCategoryCode);
                setPage(1);
              }}
            >
              <option value="all">All categories</option>
              <option value="commission">Commission / کمیشن</option>
              <option value="munshiana">Munshiana / منشیانہ</option>
              <option value="mazdoori">Mazdoori / مزدوری</option>
              <option value="laaga">Laga / لگا</option>
              <option value="local_kiraaya">Local Kiraya / لوکل کرایہ</option>
            </select>
          </FormField>
          <FormField label={screenText("screen.entryDate")} htmlFor="expense-entry-date">
            <input id="expense-entry-date" type="date" className={input} value={entryDate} onChange={(e) => setEntryDate(e.target.value)} />
          </FormField>
          <FormField label={screenText("screen.newExpenseCategory")} htmlFor="expense-category">
            <select id="expense-category" className={input} value={categoryCode} onChange={(e) => setCategoryCode(e.target.value as ExpenseCategoryCode)}>
              <option value="commission">Commission / کمیشن</option>
              <option value="munshiana">Munshiana / منشیانہ</option>
              <option value="mazdoori">Mazdoori / مزدوری</option>
              <option value="laaga">Laga / لگا</option>
              <option value="local_kiraaya">Local Kiraaya / لوکل کرایہ</option>
            </select>
          </FormField>
          <FormField label={screenText("common.amount")} htmlFor="expense-amount">
            <input id="expense-amount" className={input} value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" />
          </FormField>
          <FormField label={screenText("screen.paidTo")} htmlFor="expense-paid-to">
            <input id="expense-paid-to" className={input} value={paidTo} onChange={(e) => setPaidTo(e.target.value)} />
          </FormField>
          <FormField label={screenText("pay.method")} htmlFor="expense-method">
            <select id="expense-method" className={input} value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value as "cash" | "bank")}>
              <option value="cash">{screenText("billpage.cash")}</option>
              <option value="bank">Bank</option>
            </select>
          </FormField>
          <FormField label={screenText("common.notes")} htmlFor="expense-notes" className="sm:col-span-2">
            <input id="expense-notes" className={input} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </FormField>
        </div>
        <div className="mt-3 flex gap-2">
          <button className={btnPrimary} type="button" disabled={!entryDate || !amount || createManual.isPending} onClick={() => createManual.mutate({
            entry_date: entryDate,
            category_code: categoryCode,
            amount,
            paid_to: paidTo || null,
            payment_method: paymentMethod,
            notes: notes || null,
          })}>
            Add manual expense
          </button>
          <button className={btnSecondary} type="button" onClick={exportCsv}>Export CSV</button>
          <button className={btnSecondary} type="button" onClick={() => window.print()}>{screenText("ledgerpage.print")}</button>
        </div>
      </section>

      <section className={card}>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs uppercase text-zinc-500">
                <th className="px-3 py-2">{screenText("date.title")}</th>
                <th className="px-3 py-2">{screenText("field.commission")}</th>
                <th className="px-3 py-2">{screenText("field.munshiana")}</th>
                <th className="px-3 py-2">Mazdoori</th>
                <th className="px-3 py-2">Laga</th>
                <th className="px-3 py-2">Local Kiraya</th>
                <th className="px-3 py-2">Grand total</th>
              </tr>
            </thead>
            <tbody>
              {[...daily.entries()].map(([date, values]) => {
                const codes = ["commission", "munshiana", "mazdoori", "laaga", "local_kiraaya"];
                let total = 0;
                for (const code of codes) total += Number(values[code] ?? 0);
                return (
                  <tr key={date} className="border-b">
                    <td className="px-3 py-2">{formatDate(date)}</td>
                    {codes.map((code) => (
                      <td key={code} className="px-3 py-2">
                        {code === "laaga" && Number(values[code] ?? 0) !== 0 ? (
                          <button
                            type="button"
                            className="text-emerald-700 underline dark:text-emerald-400"
                            onClick={() => {
                              setFrom(date);
                              setTo(date);
                              setFilterCategoryCode("laaga");
                              setPage(1);
                            }}
                            title="Show Laaga bills for this date"
                          >
                            {formatPKR(values[code])}
                          </button>
                        ) : (
                          formatPKR(values[code] ?? "0")
                        )}
                      </td>
                    ))}
                    <td className="px-3 py-2 font-semibold">{formatPKR(total.toFixed(2))}</td>
                  </tr>
                );
              })}
              {daily.size === 0 && <TableMessage colSpan={7}>{screenText("screen.noExpenseEntries")}</TableMessage>}
            </tbody>
          </table>
        </div>
      </section>

      <section className={card}>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs uppercase text-zinc-500">
                <th className="px-3 py-2">{screenText("date.title")}</th>
                <th className="px-3 py-2">{screenText("product.category")}</th>
                <th className="px-3 py-2">بنام رقم / جمع رقم</th>
                <th className="px-3 py-2">{screenText("screen.source")}</th>
                <th className="px-3 py-2">{screenText("screen.enteredBy")}</th>
              </tr>
            </thead>
            <tbody>
              {entries.data?.rows.map((row) => (
                <tr key={row.id} className="border-b">
                  <td className="px-3 py-2">{formatDate(row.entry_date)}</td>
                  <td className="px-3 py-2" dir="rtl"><span className="print:hidden">{row.category_name_en} / </span>{row.category_name_ur}</td>
                  <td className={`px-3 py-2 ${row.is_reversal ? "text-red-600" : ""}`}>{row.is_reversal ? "-" : ""}{formatPKR(row.amount)}</td>
                  <td className="px-3 py-2">
                    {row.bill_id ? <Link className="text-emerald-700 underline" href={`/bills/${row.bill_id}`}>{screenText("screen.bill")}{row.bill_id}</Link> : row.source_type}
                  </td>
                  <td className="px-3 py-2">{row.entered_by ?? (row.created_by ? `User ${row.created_by}` : "system")}</td>
                </tr>
              ))}
              {(entries.data?.rows.length ?? 0) === 0 && <TableMessage colSpan={5}>{screenText("screen.noExpenseEntries")}</TableMessage>}
            </tbody>
          </table>
        </div>
        <Pagination page={page} totalPages={totalPages} total={entries.data?.total ?? 0} onPageChange={setPage} />
      </section>
    </div>
  );
}
