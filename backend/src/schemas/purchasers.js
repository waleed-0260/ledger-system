const { z } = require("zod");
const { idSchema, pageSchema, limitSchema, dateSchema } = require("./common");

const createPurchaserSchema = z.object({
  name: z.string().trim().min(1),
  phone: z.string().trim().nullable().optional(),
  address: z.string().trim().nullable().optional(),
  is_active: z.boolean().default(true),
  credit_limit: z.union([z.string(), z.number()]).nullable().optional(),
});
const purchaserListSchema = z.object({
  search: z.string().trim().optional(),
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
  idSchema, createPurchaserSchema, purchaserListSchema,
  purchaserStatementSchema, receiptSchema, adjustmentSchema, returnRefundSchema,
};