"use client";

import Link from "next/link";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { listTraderOpenBills, payTraderBills } from "@/lib/api/traders";
import type { BillDirection, Trader } from "@/lib/api/types";
import { displayDecimal, formatPKR } from "@/lib/format";
import { useLocalDate } from "@/lib/use-local-date";
import { Modal } from "./modal";
import { btnPrimary, btnSecondary, input, label } from "./ui";

function cents(value: string) {
  if (!/^\d{1,12}(\.\d{1,2})?$/.test(value)) return BigInt(0);
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole + fraction.padEnd(2, "0"));
}

function decimal(value: bigint) {
  const digits = value.toString().padStart(3, "0");
  return digits.slice(0, -2) + "." + digits.slice(-2);
}

function preview(eligible: Awaited<ReturnType<typeof listTraderOpenBills>>, entered: bigint) {
  let left = entered;
  return eligible.map(b => {
    const due = cents(b.outstanding_amount);
    const applied = left < due ? left : due;
    left -= applied;
    return { ...b, amount: decimal(applied), remaining: decimal(due - applied) };
  });
}

type Props = { trader: Trader; direction: BillDirection; onClose: () => void };

export function TraderPaymentModal({ trader, direction, onClose }: Props) {
  const qc = useQueryClient();
  const [today] = useLocalDate();
  const [date, setDate] = useState<string>();
  const paymentDate = date ?? today;
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [key] = useState(() => globalThis.crypto?.randomUUID?.() ??
    `pay-${Date.now()}-${Math.random().toString(36).slice(2)}`);
  const receive = direction === "receivable_from_trader";
  const action = receive ? "رقم وصول کریں" : "بیوپاری کو ادا کریں";
  const bills = useQuery({
    queryKey: ["trader-open-bills", trader.id],
    queryFn: () => listTraderOpenBills(trader.id),
    gcTime: 0, refetchOnWindowFocus: false,
  });
  const eligible = (bills.data ?? []).filter(b => b.direction === direction && b.bill_date <= paymentDate);
  const total = eligible.reduce((sum, b) => sum + cents(b.outstanding_amount), BigInt(0));
  const entered = cents(amount);
  const rows = preview(eligible, entered);
  const valid = !!paymentDate && paymentDate <= today && entered > 0 && entered <= total;
  const save = useMutation({
    mutationFn: () => payTraderBills(trader.id, {
      amount, payment_date: paymentDate, direction, note, idempotency_key: key,
      allocations: rows.filter(r => cents(r.amount) > 0).map(({ bill_id, amount, outstanding_amount }) =>
        ({ bill_id, amount, outstanding_amount })),
    }),
    onSuccess: () => {
      // Bill PDFs read the same cached detail as the bill page.
      void qc.invalidateQueries({ predicate: q => q.queryKey[0] !== "trader-open-bills" });
    },
  });

  return (
    <Modal open size="xl" title={trader.name + " · " + trader.trader_code}
      onClose={() => { if (!save.isPending) onClose(); }}
      footer={<>
        <button className={btnSecondary} disabled={save.isPending} onClick={onClose}>بند کریں</button>
        {!save.isSuccess && <button className={btnPrimary} disabled={!valid || save.isPending || bills.isFetching || bills.isError}
          onClick={() => save.mutate()}>{save.isPending ? "محفوظ ہو رہا ہے" : action}</button>}
      </>}>
      {save.data ? (
        <div className="space-y-3" role="status">
          <p className="font-semibold">{receive ? "رقم وصول ہو گئی" : "رقم ادا ہو گئی"} · {formatPKR(amount)}</p>
          <p className="break-all text-sm">حوالہ · {save.data.reference}</p>
          {save.data.payments.map(p => (
            <Link key={p.payment_id} className="flex flex-wrap justify-between gap-2 border-b py-2 underline"
              href={`/bills/${p.bill_id}`}>
              <span>{bills.data?.find(b => b.bill_id === p.bill_id)?.bill_no ?? p.bill_id} · {p.payment_no}</span>
              <span>{formatPKR(p.amount)}</span>
            </Link>
          ))}
        </div>
      ) : bills.isPending ? <p>بل لوڈ ہو رہے ہیں</p>
        : bills.isError ? <button className={btnSecondary} onClick={() => bills.refetch()}>دوبارہ کوشش کریں</button>
        : <div className="space-y-4 text-sm">
          <div className="rounded-xl bg-surface-muted p-3">
            <div>{receive ? "وصول کرنے ہیں" : "ادا کرنے ہیں"} · {eligible.length} بل</div>
            <div className="text-xl font-semibold tabular-nums">{formatPKR(decimal(total))}</div>
          </div>
          <fieldset disabled={save.isPending} className="grid gap-3 sm:grid-cols-2">
            <label><span className={label}>تاریخ</span>
              <input type="date" className={input} max={today} value={paymentDate} onChange={e => setDate(e.target.value)} /></label>
            <label><span className={label}>نقد رقم</span>
              <span className="flex gap-2"><input className={input} inputMode="decimal" placeholder="0"
                value={amount} onChange={e => setAmount(e.target.value.trim())} />
                <button type="button" className={btnSecondary + " shrink-0"} disabled={!eligible.length}
                  onClick={() => setAmount(displayDecimal(decimal(total)))}>مکمل</button></span></label>
            <label className="sm:col-span-2"><span className={label}>نوٹ</span>
              <input className={input} maxLength={500} value={note} onChange={e => setNote(e.target.value)} /></label>
          </fieldset>
          <p>پہلے پرانے بل ادا ہوں گے</p>
          <div className="overflow-auto">
            <table className="w-full text-right tabular-nums">
              <thead><tr><th className="text-left">بل</th><th>بقایا</th><th>ادائیگی</th><th>باقی</th></tr></thead>
              <tbody>{rows.map(row => <tr key={row.bill_id} className="border-t">
                <td className="py-2 text-left">{row.bill_no}<div className="text-xs text-text-secondary">{row.bill_date}</div></td>
                <td className="pl-2">{formatPKR(row.outstanding_amount)}</td><td className="pl-2 font-semibold">{formatPKR(row.amount)}</td>
                <td className="pl-2">{formatPKR(row.remaining)}</td>
              </tr>)}</tbody>
            </table>
          </div>
          {!eligible.length ? <p>اس تاریخ تک کوئی بقایا بل نہیں</p>
            : amount && !valid ? <p role="alert" className="text-danger">تاریخ اور رقم چیک کریں</p>
            : <p className="font-semibold">باقی رقم · {formatPKR(decimal(total - entered))}</p>}
          {save.isError && <p role="alert" className="text-danger">{save.error.message}</p>}
        </div>}
    </Modal>
  );
}
