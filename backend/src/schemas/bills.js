const { z } = require("zod");
const { idSchema, pageSchema, limitSchema, dateSchema } = require("./common");

function decimal(intDigits, fracDigits, label) {
  return z
    .union([z.string(), z.number()])
    .transform((value) => String(value).trim())
    .superRefine((value, ctx) => {
      const pattern = new RegExp(
        `^\\d{1,${intDigits}}(\\.\\d{1,${fracDigits}})?$`
      );
      if (!pattern.test(value)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${label} must be a non-negative number with up to ${fracDigits} decimal places`,
        });
      }
    });
}

const quantitySchema = decimal(11, 3, "quantity").refine(
  (value) => /[1-9]/.test(value.replace(".", "")),
  "quantity must be greater than 0"
);
const rateSchema = decimal(12, 2, "rate");
const optionalText = z.string().nullable().optional();

const createBillSchema = z.object({
  trader_id: idSchema,
  bill_date: dateSchema.optional(),
  notes: optionalText,
});

const updateBillSchema = z.object({
  bill_date: dateSchema.optional(),
  notes: optionalText,
});

const listBillsQuerySchema = z.object({
  status: z.enum(["draft", "confirmed", "cancelled"]).optional(),
  trader_id: idSchema.optional(),
  page: pageSchema,
  limit: limitSchema,
});

const createItemSchema = z.object({
  item_name: z.string().trim().min(1, "item_name is required"),
  quantity: quantitySchema,
  unit: optionalText,
  rate: rateSchema,
});

const updateItemSchema = z.object({
  item_name: z.string().trim().min(1, "item_name is required").optional(),
  quantity: quantitySchema.optional(),
  unit: optionalText,
  rate: rateSchema.optional(),
});

module.exports = {
  idSchema,
  createBillSchema,
  updateBillSchema,
  listBillsQuerySchema,
  createItemSchema,
  updateItemSchema,
};
