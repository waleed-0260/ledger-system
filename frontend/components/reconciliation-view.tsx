"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { getReconciliation, type Reconciliation } from "@/lib/api/reports";
import { addDays, businessToday } from "@/lib/report-dates";
import { formatPKR } from "@/lib/format";
import { AccountingReportTabs } from "./accounting-reports";
import { btnPrimary, btnSecondary, card, input } from "./ui";

function amount(value: string) {
  return <bdi dir="ltr" className="tabular-nums">{formatPKR(value)}</bdi>;
}

function Table({ title, headings, rows, total }: {
  title: string;
  headings: string[];
  rows: ReactNode[][];
  total?: ReactNode[];
}) {
  return (
    <section className={card + (rows.length <= 6 ? " print:break-inside-avoid" : "")}>
      <h2 className="border-b px-4 py-3 font-bold break-after-avoid">{title}</h2>
      <div className="overflow-x-auto">
        <table className="w-full text-right text-sm">
          <thead className="bg-surface-muted text-text-secondary">
            <tr>{headings.map(h => <th className="whitespace-nowrap px-3 py-2" key={h}>{h}</th>)}</tr>
          </thead>
          <tbody>
            {rows.map((row, i) => <tr key={i} className="border-t hover:bg-surface-muted">
              {row.map((cell, j) => <td key={j} className="whitespace-nowrap px-3 py-2">{cell}</td>)}
            </tr>)}
            {!rows.length && <tr><td className="p-4 text-text-secondary" colSpan={headings.length}>کوئی اندراج نہیں ملا۔</td></tr>}
          </tbody>
          {total && <tfoot className="border-t bg-surface-muted font-bold">
            <tr>{total.map((cell, i) => <td key={i} className="px-3 py-2">{cell}</td>)}</tr>
          </tfoot>}
        </table>
      </div>
    </section>
  );
}

function Summary({ data }: { data: Reconciliation }) {
  const t = data.totals;
  const metrics = [
    ["کل نقد وصولی", t.cash_in], ["خریداروں کو ادھار فروخت", t.sales],
    ["بیوپاریوں سے وصولی", t.received], ["بیوپاریوں کو ادائیگی", t.paid],
    ["نقد فروخت", t.naqad_receipts], ["خریداروں سے براہ راست وصولی", t.recovery],
    ["خریداروں کا کل بقایا", t.outstanding], ["اختتامی نقد رقم", t.closing],
  ];
  return <>
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 print:grid-cols-4 print:break-inside-avoid">
      {metrics.map(([name, value], i) => (
        <div className={card + " min-w-0 p-3 " + (i === 0 ? "bg-primary-green! text-white" : "")} key={name}>
          <div className="text-sm">{name}</div>
          <div className="mt-1 break-all text-lg font-semibold sm:text-xl">{amount(value)}</div>
        </div>
      ))}
    </div>

    {t.closing.startsWith("-") && (
      <p role="status" className="rounded-xl border border-danger/40 bg-danger/5 px-4 py-3 text-sm text-danger">
        اختتامی نقدی منفی ہے۔ ابتدائی نقدی، وصولیوں اور ادائیگیوں کے اندراجات چیک کریں۔
      </p>
    )}
    <section className={card + " p-4 print:break-inside-avoid"}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-bold">نقد حساب کی پڑتال</h2>
        <span className={data.matched ? "font-semibold text-emerald-800 dark:text-emerald-300" : "font-semibold text-danger"}>
          {data.matched ? "نقد اندراجات میں فرق نہیں" : "فرق ہے، نشان زدہ دن دیکھیں"}
        </span>
      </div>
      <p className="mt-2 text-sm leading-7 text-text-secondary">
        ابتدائی نقدی میں نقد فروخت، بیوپاریوں اور خریداروں سے وصولیاں شامل کر کے ادائیگیاں اور نقد اخراجات نکالے گئے ہیں۔
        ادھار فروخت نقد وصولی میں شامل نہیں۔
      </p>
      <dl className="mt-3 grid gap-x-6 sm:grid-cols-2 print:grid-cols-2">
        {[
          ["ابتدائی نقدی", t.opening], ["نقد فروخت کی مدات", t.cash_sales_lines],
          ["دستی نقد اخراجات", t.expenses], ["کل نقد اخراج", t.cash_out],
          ["حساب کے مطابق اختتامی رقم", t.expected], ["روکڑ بہی کا اختتامی بقایا", t.closing],
          ["نقد اور ادھار فروخت", t.total_sales], ["نقد فرق", t.difference],
        ].map(([name, value]) => <div key={name} className="flex justify-between gap-3 border-t py-2 text-sm">
          <dt>{name}</dt><dd className="font-semibold">{amount(value)}</dd>
        </div>)}
      </dl>
    </section>

    <Table title="روزانہ حساب"
      headings={["تاریخ", "نقد فروخت", "ادھار فروخت", "بیوپاری سے", "خریدار سے", "کل وصولی", "کل اخراج", "اختتامی نقدی", "فرق"]}
      rows={data.days.map(d => [
        <bdi key="date">{d.day}</bdi>, amount(d.naqad_receipts), amount(d.sales), amount(d.received),
        amount(d.recovery), amount(d.cash_in), amount(d.cash_out), amount(d.closing),
        d.matched ? "—" : <span key="diff" className="font-bold text-danger">⚠ {amount(d.difference)}</span>,
      ])}
      total={["کل", amount(t.naqad_receipts), amount(t.sales), amount(t.received), amount(t.recovery),
        amount(t.cash_in), amount(t.cash_out), amount(t.closing), amount(t.difference)]} />

    <Table title="بیوپاریوں کے بل اور نقد لین دین"
      headings={["بیوپاری", "مال کی رقم", "کٹوتیاں", "صافی", "وصولی کے بل", "نقد وصولی", "نقد ادائیگی"]}
      rows={data.traders.map(r => [
        <Link key={r.id} data-print-verbatim className="font-semibold underline" href={`/traders/${r.id}/ledger`}>{r.name} · <bdi>{r.code}</bdi></Link>,
        amount(r.gross), amount(r.deductions), amount(r.payable), amount(r.receivable), amount(r.received), amount(r.paid),
      ])}
      total={["کل", amount(t.gross), amount(t.deductions), amount(t.payable), amount(t.receivable), amount(t.received), amount(t.paid)]} />

    <Table title="خریداروں کا ادھار اور وصولیاں"
      headings={["خریدار", "پچھلا بقایا", "نیا ادھار", "براہ راست وصولی", "بل پر ادائیگی", "دیگر تبدیلیاں", "آخری بقایا"]}
      rows={data.buyers.map(r => [
        <Link key={r.id} data-print-verbatim className="font-semibold underline" href={`/purchasers/${r.id}`}>{r.name} · <bdi>{r.code}</bdi></Link>,
        amount(r.opening), amount(r.sales), amount(r.recovery), amount(r.linked), amount(r.adjustments), amount(r.closing),
      ])}
      total={["کل", amount(t.buyer_opening), amount(t.sales), amount(t.recovery), amount(t.linked),
        amount(t.adjustments), amount(t.buyer_closing)]} />
    <p className="text-sm leading-7 text-text-secondary">
      بل پر درج ادائیگی بیوپاری کے لین دین میں شمار ہوتی ہے۔ اسے نقد وصولی میں دوبارہ شامل نہیں کیا گیا۔
      دیگر تبدیلیوں میں ابتدائی اندراج، واپسی اور درستگی شامل ہیں۔ خریداروں کا پیشگی جمع {amount(t.advance)} ہے۔
    </p>
  </>;
}

export function ReconciliationView() {
  const [end, setEnd] = useState("");
  const report = useQuery({
    queryKey: ["six-day-reconciliation", end],
    queryFn: () => getReconciliation(end || undefined),
    staleTime: 0,
  });
  const data = report.data;
  const to = end || data?.to || "";
  const today = data ? businessToday() : undefined;
  return <div className="space-y-4">
    <AccountingReportTabs />
    <div dir="rtl" lang="ur" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">چھ روزہ حساب کی پڑتال</h1>
          {data && <p className="text-sm text-text-secondary">
            <bdi>{data.from}</bdi> تا <bdi>{data.to}</bdi> · تمام رقوم روپے میں
          </p>}
        </div>
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <button type="button" className={btnSecondary} disabled={!to || to < "0001-01-12"}
            onClick={() => setEnd(addDays(to, -6))}>پچھلے چھ دن</button>
          <label className="flex items-center gap-2 text-sm">آخری تاریخ
            <input type="date" dir="ltr" className={input + " w-auto!"} max={today} min="0001-01-06"
              value={to} onChange={e => { if (e.target.validity.valid) setEnd(e.target.value); }} />
          </label>
          <button type="button" className={btnSecondary} onClick={() => { if (end) setEnd(""); else void report.refetch(); }}>آج تک</button>
          <button type="button" className={btnPrimary} disabled={!data || report.isFetching || report.isError}
            onClick={() => window.print()}>رپورٹ چھاپیں</button>
        </div>
      </div>
      {report.isPending ? <p role="status">حساب تیار ہو رہا ہے۔۔۔</p>
        : report.isError ? <p role="alert" className="text-danger">رپورٹ نہیں کھل سکی۔
          <button className={btnSecondary} onClick={() => report.refetch()}>دوبارہ کوشش کریں</button></p>
        : <Summary data={report.data} />}
    </div>
  </div>;
}
