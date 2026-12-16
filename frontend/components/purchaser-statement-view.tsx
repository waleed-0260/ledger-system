"use client";

import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  getPurchaserStatement,
  receivePurchaserReceipt,
} from "@/lib/api/purchasers";
import { ApiError } from "@/lib/api/client";
import { formatDate, formatPKR } from "@/lib/format";
import { btnPrimary, btnSecondary, card, input } from "./ui";
import { FormField, PageHeader, TableMessage } from "./primitives";
import { Pagination } from "./pagination";

const PAGE_SIZE = 20;

export function PurchaserStatementView({ purchaserId }: { purchaserId: string }) {
  const queryClient = useQueryClient();
  const [from,setFrom]=useState("");
  const [to,setTo]=useState("");
  const [page,setPage]=useState(1);
  const [receiptDate,setReceiptDate]=useState("");
  const [amount,setAmount]=useState("");
  const [notes,setNotes]=useState("");
  const receiptKey=useRef<string|null>(null);
  const [receiptFailed,setReceiptFailed]=useState(false);
  const [receiptError,setReceiptError]=useState<string|null>(null);

  const statement = useQuery({
    queryKey:["purchaser-statement",purchaserId,from,to,page],
    queryFn:()=>getPurchaserStatement(purchaserId,{from:from||undefined,to:to||undefined,page,limit:PAGE_SIZE}),
  });
  const receipt = useMutation({
    mutationFn:(input:{receipt_date:string;amount:string;idempotency_key:string;notes:string|null})=>receivePurchaserReceipt(purchaserId,input),
    onSuccess:()=> {
      setAmount(""); setNotes("");
      receiptKey.current=crypto.randomUUID();
      setReceiptFailed(false);
      setReceiptError(null);
      queryClient.invalidateQueries({queryKey:["purchaser-statement",purchaserId]});
      queryClient.invalidateQueries({queryKey:["purchasers"]});
    },
    onError:(error)=>{
      setReceiptFailed(true);
      setReceiptError(error instanceof ApiError ? error.message : "Could not receive payment");
    },
  });
  function receiptInputChanged() {
    if (!receiptFailed) return;
    receiptKey.current=crypto.randomUUID();
    setReceiptFailed(false);
    setReceiptError(null);
  }
  function submitReceipt() {
    const idempotencyKey=receiptKey.current??crypto.randomUUID();
    receiptKey.current=idempotencyKey;
    receipt.mutate({
      receipt_date:receiptDate,
      amount,
      notes:notes||null,
      idempotency_key:idempotencyKey,
    });
  }
  const totalPages=Math.max(1,Math.ceil((statement.data?.total??0)/PAGE_SIZE));
  const exporter=()=>{
    const lines=["date,bill_no,type,description,debit,credit,opening,closing"];
    for(const row of statement.data?.rows??[]) {
      lines.push([row.entry_date,row.bill_no??"",row.entry_type,row.description??"",row.debit,row.credit,row.opening_balance,row.closing_balance]
        .map(v=>`"${String(v).replace(/"/g,'""')}"`).join(","));
    }
    const blob=new Blob([lines.join("\n")],{type:"text/csv;charset=utf-8"});
    const url=URL.createObjectURL(blob);
    const link=document.createElement("a");
    link.href=url;link.download=`purchaser-${purchaserId}.csv`;link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title={`${statement.data?.purchaser.name ?? "Purchaser"} / خریدار کھاتہ`}
        description={statement.data?.purchaser.code}
      />
      <section className={`${card} p-4 print:hidden`}>
        <div className="grid gap-3 sm:grid-cols-5">
          <FormField label="From" htmlFor="p-from"><input id="p-from" type="date" className={input} value={from} onChange={e=>{setFrom(e.target.value);setPage(1)}} /></FormField>
          <FormField label="To" htmlFor="p-to"><input id="p-to" type="date" className={input} value={to} onChange={e=>{setTo(e.target.value);setPage(1)}} /></FormField>
          <FormField label="Receipt date" htmlFor="p-receipt-date"><input id="p-receipt-date" type="date" className={input} value={receiptDate} onChange={e=>setReceiptDate(e.target.value)} /></FormField>
          <FormField label="Amount" htmlFor="p-amount"><input id="p-amount" className={input} value={amount} onChange={e=>{receiptInputChanged();setAmount(e.target.value)}} /></FormField>
          <FormField label="Notes" htmlFor="p-notes"><input id="p-notes" className={input} value={notes} onChange={e=>{receiptInputChanged();setNotes(e.target.value)}} /></FormField>
        </div>
        {receiptError&&<p className="mt-2 text-sm text-red-600">{receiptError}</p>}
        <div className="mt-3 flex gap-2">
          <button type="button" className={btnPrimary} disabled={!receiptDate||!amount||receipt.isPending} onClick={submitReceipt}>{receipt.isPending?"Receiving...":"Receive payment"}</button>
          <button type="button" className={btnSecondary} onClick={exporter}>Export CSV</button>
          <button type="button" className={btnSecondary} onClick={()=>window.print()}>Print</button>
        </div>
      </section>
      <section className={`${card} p-4`}>
        <div className="text-sm text-zinc-500">Current balance / موجودہ بقایا</div>
        <div className="mt-1 text-2xl font-semibold">{formatPKR(statement.data?.balance ?? "0")}</div>
      </section>
      <section className={card}>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs uppercase text-zinc-500">
                <th className="px-3 py-2">Date</th>
                <th className="px-3 py-2">Bill</th>
                <th className="px-3 py-2">Details</th>
                <th className="px-3 py-2">بنام رقم (Debit)</th>
                <th className="px-3 py-2">جمع رقم (Credit)</th>
                <th className="px-3 py-2">Bill credit applied</th>
                <th className="px-3 py-2">Opening</th>
                <th className="px-3 py-2">Closing</th>
              </tr>
            </thead>
            <tbody>
              {statement.data?.rows.map(row=>(
                <tr key={row.id} className="border-b">
                  <td className="px-3 py-2">{formatDate(row.entry_date)}</td>
                  <td className="px-3 py-2">{row.bill_id ? <a className="text-emerald-700 underline" href={`/bills/${row.bill_id}`}>{row.bill_no ?? row.bill_id}</a> : "-"}</td>
                  <td className="px-3 py-2">{row.description ?? row.entry_type}{row.is_reversal ? " (Reversal)" : ""}</td>
                  <td className="px-3 py-2">{formatPKR(row.debit)}</td>
                  <td className="px-3 py-2">{formatPKR(row.credit)}</td>
                  <td className="px-3 py-2">
                    {row.bill_collection ? (
                      <div className="min-w-40">
                        <div>Applied: {formatPKR(row.bill_collection.paid_amount)}</div>
                        <div className="text-xs text-zinc-500">
                          Outstanding: {formatPKR(row.bill_collection.outstanding_amount)}
                        </div>
                      </div>
                    ) : "-"}
                  </td>
                  <td className="px-3 py-2">{formatPKR(row.opening_balance)}</td>
                  <td className="px-3 py-2 font-semibold">{formatPKR(row.closing_balance)}</td>
                </tr>
              ))}
              {((statement.data?.rows.length ?? 0) === 0) && <TableMessage colSpan={8}>No ledger entries.</TableMessage>}
            </tbody>
          </table>
        </div>
        <Pagination page={page} totalPages={totalPages} total={statement.data?.total??0} onPageChange={setPage}/>
      </section>
    </div>
  );
}