"use client";

import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "@/lib/api/client";
import { recordPayment } from "@/lib/api/payments";
import { formatPKR } from "@/lib/format";
import { Bi, biText } from "@/lib/i18n/bi";
import { Modal } from "./modal";
import { FormField } from "./primitives";
import { btnPrimary, btnSecondary, input } from "./ui";

const AMOUNT_PATTERN = /^\d{1,12}(\.\d{1,2})?$/;

function newIdempotencyKey(): string {
  const cryptoObj = globalThis.crypto;
  if (cryptoObj && typeof cryptoObj.randomUUID === "function") {
    return cryptoObj.randomUUID();
  }
  return `pay-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

function todayISO(): string {
  const now = new Date(); // prerender-safe in effect/init only
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

export function RecordPaymentModal({
  open,
  billId,
  billNo,
  outstanding,
  onClose,
  onRecorded,
}: {
  open: boolean;
  billId: string;
  billNo: string;
  outstanding: string;
  onClose: () => void;
  onRecorded?: () => void;
}) {
  const queryClient = useQueryClient();

  const [amount, setAmount] = useState("");
  const [paymentDate, setPaymentDate] = useState("");
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [idempotencyKey, setIdempotencyKey] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setAmount("");
    setPaymentDate(todayISO());
    setReference("");
    setNote("");
    setError(null);
    setIdempotencyKey(newIdempotencyKey());
  }, [open]);

  const record = useMutation({
    mutationFn: () =>
      recordPayment(billId, {
        amount: amount.trim(),
        payment_date: paymentDate,
        reference: reference.trim() || null,
        note: note.trim() || null,
        idempotency_key: idempotencyKey,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["bill", billId] });
      queryClient.invalidateQueries({ queryKey: ["bills"] });
      queryClient.invalidateQueries({ queryKey: ["dues"] });
      queryClient.invalidateQueries({ queryKey: ["cash-book"] });
      queryClient.invalidateQueries({ queryKey: ["traders"] });
      onRecorded?.();
      onClose();
    },
    onError: (err) => {
      setError(
        err instanceof ApiError ? err.message : biText("billpage.couldNotRecordPayment")
      );
    },
  });

  function submit() {
    const value = amount.trim();
    if (!AMOUNT_PATTERN.test(value) || Number(value) <= 0) {
      setError(biText("billpage.amountMustBePositive"));
      return;
    }
    if (Number(value) > Number(outstanding)) {
      setError(`${biText("billpage.amountExceeds")}: ${formatPKR(outstanding)}`);
      return;
    }
    if (!paymentDate) {
      setError(biText("billpage.paymentDateRequired"));
      return;
    }
    setError(null);
    record.mutate();
  }

  return (
    <Modal
      open={open}
      title={<span><Bi k="billpage.recordPayment" /> â€” {billNo}</span>}
      ariaLabel={`${biText("billpage.recordPayment")} â€” ${billNo}`}
      onClose={onClose}
      footer={
        <>
          <button
            type="button"
            className={btnSecondary}
            onClick={onClose}
            disabled={record.isPending}
          >
            <Bi k="action.cancel" layout="stacked" />
          </button>
          <button
            type="button"
            className={btnPrimary}
            onClick={submit}
            disabled={record.isPending || !idempotencyKey}
          >
            {record.isPending ? <Bi k="state.loading" layout="stacked" /> : <Bi k="billpage.recordPayment" layout="stacked" />}
          </button>
        </>
      }
        >
      <div className="space-y-4">
        <div className="flex items-center justify-between rounded-md border border-zinc-200 px-3 py-2 text-sm dark:border-zinc-800">
          <span className="text-zinc-500"><Bi k="billpage.outstanding" /></span>
          <span className="font-semibold tabular-nums">
            {formatPKR(outstanding)}
          </span>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <FormField label={<Bi k="billpage.amount" />} htmlFor="payment-amount">
            <input
              id="payment-amount"
              className={`${input} text-right tabular-nums`}
              inputMode="decimal"
              placeholder="0.00"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              disabled={record.isPending}
            />
          </FormField>
          <FormField label={<Bi k="billpage.paymentDate" />} htmlFor="payment-date">
            <input
              id="payment-date"
              type="date"
              className={input}
              value={paymentDate}
              onChange={(e) => setPaymentDate(e.target.value)}
              disabled={record.isPending}
            />
          </FormField>
        </div>

        <FormField label={<><Bi k="billpage.reference" /> (<Bi k="billpage.optional" />)</>} htmlFor="payment-reference">
          <input
            id="payment-reference"
            className={input}
            placeholder={biText("billpage.reference")}
            value={reference}
            onChange={(e) => setReference(e.target.value)}
            disabled={record.isPending}
          />
        </FormField>

        <FormField label={<><Bi k="billpage.note" /> (<Bi k="billpage.optional" />)</>} htmlFor="payment-note">
          <textarea
            id="payment-note"
            className={input}
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            disabled={record.isPending}
          />
        </FormField>

        <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300">
          <Bi k="billpage.recordPaymentHint" />
        </p>

        {error && <p className="text-sm text-red-600">{error}</p>}
      </div>
    </Modal>
  );
}
