const Decimal = require("decimal.js");
const { z } = require("zod");
const { dateSchema, idSchema } = require("./common");

// Money arrives as a string or JSON number. Reject negatives, more than two
// decimals, and values wider than NUMERIC(14,2). Never silently round.
const amountSchema = z
  .union([z.string(), z.number()])
  .transform((value) => String(value).trim())
  .refine(
    (value) => /^\d{1,12}(\.\d{1,2})?$/.test(value),
    "amount must be a positive number with at most 2 decimal places"
  )
  .refine((value) => Number(value) > 0, "amount must be greater than zero");

const recordPaymentSchema = z.object({
  amount: amountSchema,
  payment_date: dateSchema,
  reference: z.string().trim().max(200).optional().nullable(),
  note: z.string().trim().max(500).optional().nullable(),
  idempotency_key: z.string().trim().min(8).max(200),
});

const traderPaymentSchema = recordPaymentSchema.omit({ reference: true }).extend({
  direction: z.enum(["receivable_from_trader", "payable_to_trader"]),
  idempotency_key: z.string().regex(/^[A-Za-z0-9-]{8,100}$/),
  allocations: z.array(z.object({
    bill_id: idSchema, amount: amountSchema, outstanding_amount: amountSchema,
  }).strict()).min(1),
}).strict().refine(payload => {
  // Field errors must remain validation errors, including malformed money.
  if (![payload.amount, ...payload.allocations.map(row => row.amount)].every(value => /^\d{1,12}(\.\d{1,2})?$/.test(value))) return false;
  return payload.allocations.reduce((sum, row) => sum.plus(row.amount), new Decimal(0)).eq(payload.amount);
}, "Allocations must add up to the payment amount");

const reversePaymentSchema = z.object({
  reason: z.string().trim().min(3).max(500),
});

const dueDateSchema = z.object({
  due_date: dateSchema.nullable(),
});

module.exports = { traderPaymentSchema, recordPaymentSchema, reversePaymentSchema, dueDateSchema };
