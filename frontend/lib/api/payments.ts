import { apiRequest } from "./client";
import type { BillDue, Payment, PaymentDetail, PaymentResult } from "./types";

export type RecordPaymentInput = {
  amount: string;
  payment_date: string;
  reference?: string | null;
  note?: string | null;
  idempotency_key: string;
};

export function recordPayment(
  billId: string,
  input: RecordPaymentInput
): Promise<PaymentResult> {
  return apiRequest<PaymentResult>(`/api/bills/${billId}/payments`, {
    method: "POST",
    body: input,
  });
}

export function listBillPayments(billId: string): Promise<Payment[]> {
  return apiRequest<Payment[]>(`/api/bills/${billId}/payments`);
}

export function getPayment(id: string): Promise<PaymentDetail> {
  return apiRequest<PaymentDetail>(`/api/payments/${id}`);
}

export function reversePayment(
  id: string,
  reason: string
): Promise<PaymentResult> {
  return apiRequest<PaymentResult>(`/api/payments/${id}/reverse`, {
    method: "POST",
    body: { reason },
  });
}

export function setDueDate(
  billId: string,
  dueDate: string | null
): Promise<BillDue> {
  return apiRequest<BillDue>(`/api/bills/${billId}/due-date`, {
    method: "PATCH",
    body: { due_date: dueDate },
  });
}
