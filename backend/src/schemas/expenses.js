const { z } = require("zod");
const { idSchema, pageSchema, limitSchema, dateSchema } = require("./common");

const manualExpenseSchema = z.object({
  entry_date: dateSchema,
  category_code: z.enum([
    "commission",
    "munshiana",
    "bastoori",
    "mazdoori",
    "laaga",
    "local_kiraaya",
    "other",
  ]),
  amount: z.union([z.string(), z.number()]).transform((value) => String(value)),
  paid_to: z.string().trim().min(1).nullable().optional(),
  payment_method: z.enum(["cash", "bank"]),
  vehicle_id: idSchema.optional(),
  notes: z.string().trim().nullable().optional(),
});

const expenseListQuerySchema = z.object({
  from: dateSchema.optional(),
  to: dateSchema.optional(),
  category_id: idSchema.optional(),
  category_code: z.enum([
    "commission",
    "munshiana",
    "bastoori",
    "mazdoori",
    "laaga",
    "local_kiraaya",
    "other",
  ]).optional(),
  bill_id: idSchema.optional(),
  page: pageSchema,
  limit: limitSchema,
});

const expenseDailyQuerySchema = z.object({
  from: dateSchema.optional(),
  to: dateSchema.optional(),
  category_id: idSchema.optional(),
});

module.exports = { manualExpenseSchema, expenseListQuerySchema, expenseDailyQuerySchema };
