"use client";

import { biText as screenText } from "@/lib/i18n/bi";
import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getPurchaserStatement, receivePurchaserReceipt } from "@/lib/api/purchasers";
import { ApiError } from "@/lib/api/client";
import { formatDate, formatPKR } from "@/lib/format";
import { tBuyer } from "@/lib/i18n/buyers";
import { Bi } from "@/lib/i18n/bi";
import { btnPrimary, btnSecondary, card, input } from "./ui";
import { FormField, PageHeader, Pill, TableMessage } from "./primitives";
import { Pagination } from "./pagination";

const PAGE_SIZE = 20;

export function PurchaserStatementView({ purchaserId }: { purchaserId: string }) {
  const queryClient = useQueryClient();
  const t = (k: Parameters<typeof tBuyer>[0]) => tBuyer(k, "en");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const [receiptDate, setReceiptDate] = useState("");
  const [amount, setAmount] = useState("");
  const [notes, setNotes] = useState("");
  const receiptKey = useRef<string | null>(null);
  const [receiptFailed, setReceiptFailed] = useState(false);
  const [receiptError, setReceiptError] = useState<string | null>(null);

  const statement = useQuery({
    queryKey: ["purchaser-statement", purchaserId, from, to, page],
    queryFn: () => getPurchaserStatement(purchaserId, { from: from || undefined, to: to || undefined, page, limit: PAGE_SIZE }),
  });
  const receipt = useMutation({
    mutationFn: (input: { receipt_date: string; amount: string; idempotency_key: string; notes: string | null }) => receivePurchaserReceipt(purchaserId, input),
    onSuccess: () => {
      setPage(1);
      setAmount(""); setNotes(""); receiptKey.current = crypto.randomUUID(); setReceiptFailed(false); setReceiptError(null);
      queryClient.invalidateQueries({ queryKey: ["purchaser-statement", purchaserId] });
      queryClient.invalidateQueries({ queryKey: ["purchasers"] });
      queryClient.invalidateQueries({ queryKey: ["buyers-summary"] });
    },
    onError: (error) => { setReceiptFailed(true); setReceiptError(error instanceof ApiError ? error.message : "Could not receive payment"); },
  });
  function receiptInputChanged() { if (!receiptFailed) return; receiptKey.current = crypto.randomUUID(); setReceiptFailed(false); setReceiptError(null); }
  function submitReceipt() { const idempotencyKey = receiptKey.current ?? crypto.randomUUID(); receiptKey.current = idempotencyKey; receipt.mutate({ receipt_date: receiptDate, amount, notes: notes || null, idempotency_key: idempotencyKey }); }
  const totalPages = Math.max(1, Math.ceil((statement.data?.total ?? 0) / PAGE_SIZE));

  return (
    <div className="space-y-4">
      <PageHeader
        title={statement.data?.purchaser.name ?? <Bi k="purchaser.plural" />}
        description={statement.data?.purchaser.buyer_number ?? statement.data?.purchaser.code}
        actions={<Pill tone={(Number(statement.data?.balance ?? 0) > 0) ? "warning" : "success"} size="md"><Bi k="purchaser.balance" />: {formatPKR(statement.data?.balance ?? "0")}</Pill>}
      />

      <section className={`${card} p-4`}>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 text-sm">
          <div><div className="text-xs text-zinc-500"><Bi k="purchaser.phone" /></div><div>{statement.data?.purchaser.phone ?? "-"}</div></div>
          <div><div className="text-xs text-zinc-500"><Bi k="purchaser.address" /></div><div>{statement.data?.purchaser.address ?? "-"}</div></div>
          <div><div className="text-xs text-zinc-500">{t("defaultPaymentType")}</div><div>{statement.data?.purchaser.default_payment_type ?? "credit"}</div></div>
          <div><div className="text-xs text-zinc-500">{t("status")}</div><div>{statement.data?.purchaser.is_active ? t("active") : t("inactive")}</div></div>
        </div>
        {statement.data?.purchaser.notes && <div className="mt-3 text-sm"><span className="text-zinc-500"><Bi k="common.notes" />: </span>{statement.data.purchaser.notes}</div>}
      </section>

      <section className={`${card} p-4 print:hidden`}>
        <div className="grid gap-3 sm:grid-cols-5">
          <FormField label={<Bi k="report.dateFrom" />} htmlFor="p-from"><input id="p-from" type="date" className={input} value={from} onChange={e => { setFrom(e.target.value); setPage(1); }} /></FormField>
          <FormField label={<Bi k="report.dateTo" />} htmlFor="p-to"><input id="p-to" type="date" className={input} value={to} onChange={e => { setTo(e.target.value); setPage(1); }} /></FormField>
          <FormField label={screenText("pay.receiptDate")} htmlFor="p-receipt-date"><input id="p-receipt-date" type="date" className={input} value={receiptDate} onChange={e => setReceiptDate(e.target.value)} /></FormField>
          <FormField label={<Bi k="common.amount" />} htmlFor="p-amount"><input id="p-amount" className={input} value={amount} onChange={e => { receiptInputChanged(); setAmount(e.target.value); }} /></FormField>
          <FormField label={<Bi k="common.notes" />} htmlFor="p-notes"><input id="p-notes" className={input} value={notes} onChange={e => { receiptInputChanged(); setNotes(e.target.value); }} /></FormField>
        </div>
        {receiptError && <p className="mt-2 text-sm text-red-600">{receiptError}</p>}
        <div className="mt-3 flex gap-2">
          <button type="button" className={btnPrimary} disabled={!receiptDate || !amount || receipt.isPending} onClick={submitReceipt}>{receipt.isPending ? <Bi k="state.loading" layout="stacked" /> : <Bi k="pay.receive" layout="stacked" />}</button>
          <button type="button" className={btnSecondary} onClick={() => window.print()}><Bi k="report.print" layout="stacked" /></button>
        </div>
        <p className="mt-2 text-xs text-zinc-500">{t("statementHint")}</p>
      </section>

      <section className={card}>
        <div className="border-b px-4 py-3 text-sm font-medium"><Bi k="purchaser.history" /></div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="border-b text-left text-xs uppercase text-zinc-500">
              <th className="px-3 py-2"><Bi k="date.title" layout="stacked" /></th><th className="px-3 py-2"><Bi k="bill.number" layout="stacked" /></th><th className="px-3 py-2"><Bi k="field.description" layout="stacked" /></th><th className="px-3 py-2"><Bi k="col.debit" layout="stacked" /></th><th className="px-3 py-2"><Bi k="col.credit" layout="stacked" /></th><th className="px-3 py-2"><Bi k="pay.slipNumber" layout="stacked" /></th><th className="px-3 py-2">{screenText("screen.billCreditApplied")}</th><th className="px-3 py-2"><Bi k="balance.closing" layout="stacked" /></th>
            </tr></thead>
            <tbody>
              {statement.data?.rows.map(row => (
                <tr key={row.id} className="border-b">
                  <td className="px-3 py-2">{formatDate(row.entry_date)}</td>
                  <td className="px-3 py-2">{row.bill_id ? <a className="text-emerald-700 underline" href={`/bills/${row.bill_id}`}>{row.bill_no ?? row.bill_id}</a> : "-"}</td>
                  <td className="px-3 py-2">{row.description ?? row.entry_type}{row.is_reversal ? " (Reversal)" : ""}</td>
                  <td className="whitespace-nowrap px-3 py-2 tabular-nums">
                    {Number(row.credit) > 0 && Number(row.debit) === 0 && Number(row.opening_balance) > 0 ? (
                      <>
                        <div className="text-xs text-text-secondary"><Bi k="balance.opening" /></div>
                        {formatPKR(row.opening_balance)}
                      </>
                    ) : formatPKR(row.debit)}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 tabular-nums">{formatPKR(row.credit)}</td>
                  <td className="px-3 py-2">{row.slip_no ?? "-"}</td>
                  <td className="px-3 py-2">{row.bill_collection ? <div className="min-w-40"><div><Bi k="pay.amountPaid" />: {formatPKR(row.bill_collection.paid_amount)}</div><div className="text-xs text-zinc-500"><Bi k="amount.outstanding" />: {formatPKR(row.bill_collection.outstanding_amount)}</div></div> : "-"}</td>
                  <td className="whitespace-nowrap px-3 py-2 font-semibold tabular-nums">
                    {formatPKR(row.closing_balance)}
                  </td>
                </tr>
              ))}
              {((statement.data?.rows.length ?? 0) === 0) && <TableMessage colSpan={8}><Bi k="state.noRecords" /></TableMessage>}
            </tbody>
          </table>
        </div>
        <Pagination page={page} totalPages={totalPages} total={statement.data?.total ?? 0} onPageChange={setPage} />
      </section>
    </div>
  );
}
