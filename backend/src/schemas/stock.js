const { z } = require("zod");
const { idSchema, pageSchema, limitSchema, dateSchema } = require("./common");

function quantitySchema(label) {
  return z
    .union([z.string(), z.number()])
    .transform((value) => String(value).trim())
    .superRefine((value, ctx) => {
      if (!/^\d{1,11}(\.\d{1,3})?$/.test(value) || Number(value) <= 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${label} must be greater than zero with up to 3 decimal places`,
        });
      }
    });
}

const nonNegativeQuantitySchema = z
  .union([z.string(), z.number()])
  .transform((value) => String(value).trim())
  .superRefine((value, ctx) => {
    if (!/^\d{1,11}(\.\d{1,3})?$/.test(value)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "must be a non-negative number with up to 3 decimal places",
      });
    }
  });

const productSchema = z.object({
  code: z.string().trim().min(1).max(40).optional(),
  name_en: z.string().trim().min(1).max(160),
  name_ur: z.string().trim().max(160).nullable().optional(),
  category: z.string().trim().max(80).nullable().optional(),
  default_unit_id: idSchema,
  current_stock: nonNegativeQuantitySchema.optional(),
  low_stock_threshold: nonNegativeQuantitySchema.nullable().optional(),
});

const stockListSchema = z.object({
  search: z.string().trim().max(120).optional(),
  page: pageSchema,
  limit: limitSchema,
});

const stockLedgerSchema = z.object({
  page: pageSchema,
  limit: limitSchema,
});

const receivingLineSchema = z.object({
  product_id: idSchema,
  unit_id: idSchema,
  quantity: quantitySchema("quantity"),
});

const receivingSchema = z.object({
  trader_id: idSchema,
  vehicle_no: z.string().trim().max(40).nullable().optional(),
  received_date: dateSchema.optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
  lines: z.array(receivingLineSchema).min(1).max(100),
});

const adjustmentSchema = z.object({
  product_id: idSchema,
  entry_date: dateSchema.optional(),
  direction: z.enum(["increase", "decrease"]),
  quantity: quantitySchema("quantity"),
  reason: z.string().trim().min(5).max(1000),
});

const stockSettingSchema = z.object({
  allow_negative_stock: z.boolean(),
});

module.exports = {
  productSchema,
  stockListSchema,
  stockLedgerSchema,
  receivingSchema,
  adjustmentSchema,
  stockSettingSchema,
};
