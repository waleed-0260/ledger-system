const { z } = require("zod");
const { idSchema, pageSchema, limitSchema, dateSchema } = require("./common");

const phoneSchema = z
  .string()
  .trim()
  .max(30)
  .regex(/^[+\d\s().-]*$/, "invalid phone format")
  .nullable()
  .optional();

const createPurchaserSchema = z.object({
  name: z.string().trim().min(1),
  phone: phoneSchema,
  address: z.string().trim().nullable().optional(),
  default_payment_type: z.enum(["cash", "credit"]).default("credit"),
  notes: z.string().trim().nullable().optional(),
  is_active: z.boolean().default(true),
  credit_limit: z.union([z.string(), z.number()]).nullable().optional(),
  opening_balance: z.union([z.string(), z.number()]).default("0"),
  opening_credit: z.union([z.string(), z.number()]).default("0"),
  opening_date: dateSchema.optional(),
  confirm_duplicate: z.boolean().optional().default(false),
});

const updatePurchaserSchema = z
  .object({
    name: z.string().trim().min(1).optional(),
    phone: phoneSchema,
    address: z.string().trim().nullable().optional(),
    default_payment_type: z.enum(["cash", "credit"]).optional(),
    notes: z.string().trim().nullable().optional(),
    debit: z.union([z.string(), z.number()]).optional(),
    credit: z.union([z.string(), z.number()]).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, {
    message: "no valid fields to update",
  });

const purchaserListSchema = z.object({
  search: z.string().trim().optional(),
  type: z.enum(["cash", "credit"]).optional(),
  active: z.enum(["true", "false"]).optional(),
  page: pageSchema,
  limit: limitSchema,
});
const purchaserStatementSchema = z.object({
  from: dateSchema.optional(),
  to: dateSchema.optional(),
  page: pageSchema,
  limit: limitSchema,
});
const receiptSchema = z.object({
  receipt_date: dateSchema,
  amount: z.union([z.string(), z.number()]),
  slip_no: z.string().trim().max(60).nullable().optional(),
  idempotency_key: z.string().trim().min(1).optional(),
  notes: z.string().trim().nullable().optional(),
});
const adjustmentSchema = z.object({
  entry_date: dateSchema,
  amount: z.union([z.string(), z.number()]),
  direction: z.enum(["increase", "decrease"]),
  reason: z.string().trim().min(3),
});
const returnRefundSchema = z.object({
  entry_date: dateSchema,
  amount: z.union([z.string(), z.number()]),
  reason: z.string().trim().min(3),
  bill_id: idSchema.optional(),
  bill_no: z.string().trim().nullable().optional(),
});

module.exports = {
  idSchema,
  createPurchaserSchema,
  updatePurchaserSchema,
  purchaserListSchema,
  purchaserStatementSchema,
  receiptSchema,
  adjustmentSchema,
  returnRefundSchema,
};
