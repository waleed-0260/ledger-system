"use client";

import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { receivePurchaserReceipt } from "@/lib/api/purchasers";
import { ApiError } from "@/lib/api/client";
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
  return `receipt-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

function todayISO(): string {
  const now = new Date(); // prerender-safe in effect/init only
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

export function PurchaserRecoveryModal({
  purchaserId,
  purchaserName,
  balance,
  onClose,
}: {
  purchaserId: string;
  purchaserName: string;
  balance: string;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [amount, setAmount] = useState("");
  const [slipNo, setSlipNo] = useState("");
  const [receiptDate, setReceiptDate] = useState("");
  const [idempotencyKey] = useState(() => newIdempotencyKey());
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { setReceiptDate((v) => v || todayISO()); }, []);

  const save = useMutation({
    mutationFn: () =>
      receivePurchaserReceipt(purchaserId, {
        amount: amount.trim(),
        receipt_date: receiptDate,
        slip_no: slipNo.trim() || null,
        idempotency_key: idempotencyKey,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["purchasers"] });
      queryClient.invalidateQueries({ queryKey: ["buyers-summary"] });
      queryClient.invalidateQueries({ queryKey: ["purchaser-statement", purchaserId] });
      queryClient.invalidateQueries({ queryKey: ["cash-book"] });
      onClose();
    },
    onError: (err) => {
      setError(err instanceof ApiError ? err.message : biText("pay.couldNotRecordRecovery"));
    },
  });

  function submit() {
    const value = amount.trim();
    if (!AMOUNT_PATTERN.test(value) || Number(value) <= 0) {
      setError(biText("billpage.amountMustBePositive"));
      return;
    }
    if (!receiptDate) {
      setError(biText("billpage.paymentDateRequired"));
      return;
    }
    setError(null);
    save.mutate();
  }

  return (
    <Modal
      open
      title={<span><Bi k="pay.paymentEntry" /> ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â {purchaserName}</span>}
      ariaLabel={`${biText("pay.paymentEntry")} ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â ${purchaserName}`}
      onClose={onClose}
      footer={
        <>
          <button type="button" className={btnSecondary} onClick={onClose} disabled={save.isPending}>
            <Bi k="action.cancel" layout="stacked" />
          </button>
          <button type="button" className={btnPrimary} onClick={submit} disabled={save.isPending || !idempotencyKey}>
            {save.isPending ? <Bi k="state.loading" layout="stacked" /> : <Bi k="purchaser.recoverPayment" layout="stacked" />}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex items-center justify-between rounded-md border border-zinc-200 px-3 py-2 text-sm dark:border-zinc-800">
          <span className="text-zinc-500"><Bi k="purchaser.balance" /></span>
          <span className="font-semibold tabular-nums">{formatPKR(balance)}</span>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <FormField label={<Bi k="pay.cashReceived" />} htmlFor="purchaser-recovery-amount">
            <input
              id="purchaser-recovery-amount"
              className={`${input} text-right tabular-nums`}
              inputMode="decimal"
              placeholder="0.00"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              disabled={save.isPending}
            />
          </FormField>
          <FormField label={<Bi k="pay.slipNumber" />} htmlFor="purchaser-recovery-slip">
            <input
              id="purchaser-recovery-slip"
              className={input}
              value={slipNo}
              onChange={(e) => setSlipNo(e.target.value)}
              disabled={save.isPending}
            />
          </FormField>
        </div>

        <FormField label={<Bi k="pay.receiptDate" />} htmlFor="purchaser-recovery-date">
          <input
            id="purchaser-recovery-date"
            type="date"
            className={input}
            value={receiptDate}
            onChange={(e) => setReceiptDate(e.target.value)}
            disabled={save.isPending}
          />
        </FormField>

        {error && <p className="text-sm text-red-600">{error}</p>}
      </div>
    </Modal>
  );
}
