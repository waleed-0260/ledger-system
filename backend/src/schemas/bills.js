const { z } = require("zod");
const { idSchema, pageSchema, limitSchema, dateSchema } = require("./common");
const { LAAGA_CONFIG } = require("../config/laagaConfig");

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
const laagaRateSchema = decimal(8, 2, "laaga_rate");
const deductionValueSchema = decimal(10, 4, "value");
const inayatValueSchema = decimal(14, 4, "value");
const inayatMethodSchema = z.enum(["per_unit", "percent", "fixed_total"]);
const optionalText = z.string().nullable().optional();

const directionSchema = z.enum([
  "payable_to_trader",
  "receivable_from_trader",
]);
const calcMethodSchema = z.enum(["fixed", "percent"]);

const vehicleIncomingFields = {
  product_id: idSchema.nullable().optional(),
  product_code: z.string().trim().max(40).nullable().optional(),
  create_product: z.boolean().optional(),
  item_name: z.string().trim().min(1, "item_name is required"),
  unit: z.string().trim().min(1, "unit is required"),
  quantity: quantitySchema,
  rate: rateSchema.nullable().optional(),
  payment_type: z.enum(["cash", "credit"]).optional(),
  purchaser_id: idSchema.nullable().optional(),
  inayat_sale_method: inayatMethodSchema.nullable().optional(),
  inayat_sale_value: inayatValueSchema.optional(),
};

const vehicleIncomingItemSchema = z.object(vehicleIncomingFields);

const createBillSchema = z.object({
  trader_id: idSchema,
  purchaser_id: idSchema.optional(),
  direction: directionSchema.default("payable_to_trader"),
  bill_date: dateSchema.optional(),
  notes: optionalText,
  inayat_sale_enabled: z.boolean().optional(),
  laaga_enabled: z.boolean().optional(),
  laaga_rate: laagaRateSchema.optional(),
  laaga_unit: z.enum(LAAGA_CONFIG.UNIT_OPTIONS).optional(),
  vehicle: z.object({
    vehicle_number: z.string().trim().min(1).max(40),
    marka: z.string().trim().max(120).nullable().optional(),
    arrival_date: dateSchema.optional(),
    incoming_items: z.array(vehicleIncomingItemSchema).max(100).optional(),
  }).optional(),
});

const updateBillSchema = z.object({
  purchaser_id: idSchema.nullable().optional(),
  bill_date: dateSchema.optional(),
  notes: optionalText,
  direction: directionSchema.optional(),
  inayat_sale_enabled: z.boolean().optional(),
  laaga_enabled: z.boolean().optional(),
  laaga_rate: laagaRateSchema.optional(),
  laaga_unit: z.enum(LAAGA_CONFIG.UNIT_OPTIONS).optional(),
});

const updateInayatSchema = z.object({
  enabled: z.boolean(),
  method: inayatMethodSchema.optional(),
  value: inayatValueSchema.optional(),
});

const applyInayatSchema = z.object({
  method: inayatMethodSchema,
  value: inayatValueSchema,
});

const createBillDeductionSchema = z.object({
  deduction_type_id: idSchema,
  calc_method: calcMethodSchema,
  value: deductionValueSchema,
  note: optionalText,
});

const updateBillDeductionSchema = z.object({
  calc_method: calcMethodSchema.optional(),
  value: deductionValueSchema.optional(),
  note: optionalText,
});

const voidBillSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(5, "reason must be at least 5 characters"),
});

const listBillsQuerySchema = z.object({
  status: z.enum(["draft", "confirmed", "cancelled"]).optional(),
  trader_id: idSchema.optional(),
  vehicle_number: z.string().trim().min(1).max(40).optional(),
  page: pageSchema,
  limit: limitSchema,
});

const createIncomingItemSchema = z.object(vehicleIncomingFields);

const updateIncomingItemSchema = z.object({
  product_id: idSchema.nullable().optional(),
  item_name: z.string().trim().min(1, "item_name is required").optional(),
  unit: z.string().trim().min(1, "unit is required").optional(),
  quantity: quantitySchema.optional(),
  rate: rateSchema.nullable().optional(),
  payment_type: z.enum(["cash", "credit"]).optional(),
  purchaser_id: idSchema.nullable().optional(),
  inayat_sale_method: inayatMethodSchema.nullable().optional(),
  inayat_sale_value: inayatValueSchema.optional(),
});

const createItemSchema = z.object({
  item_name: z.string().trim().min(1, "item_name is required"),
  product_id: idSchema.nullable().optional(),
  quantity: quantitySchema,
  unit: optionalText,
  rate: rateSchema,
  inayat_sale_method: inayatMethodSchema.optional(),
  inayat_sale_value: inayatValueSchema.optional(),
  purchaser_id: idSchema.nullable().optional(),
  payment_type: z.enum(["cash", "credit"]).optional(),
}).superRefine((item, ctx) => {
  if (item.payment_type === "credit" && !item.purchaser_id) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["purchaser_id"],
      message: "purchaser_id is required for credit sales",
    });
  }
  if (item.payment_type === "cash" && item.purchaser_id != null) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["purchaser_id"],
      message: "purchaser_id must be null for cash sales (Naqad)",
    });
  }
});

const updateItemSchema = z.object({
  item_name: z.string().trim().min(1, "item_name is required").optional(),
  product_id: idSchema.nullable().optional(),
  quantity: quantitySchema.optional(),
  unit: optionalText,
  rate: rateSchema.optional(),
  inayat_sale_method: inayatMethodSchema.optional(),
  inayat_sale_value: inayatValueSchema.optional(),
  purchaser_id: idSchema.nullable().optional(),
  payment_type: z.enum(["cash", "credit"]).optional(),
}).superRefine((item, ctx) => {
  if (item.payment_type === "credit" && item.purchaser_id === null) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["purchaser_id"],
      message: "purchaser_id is required for credit sales",
    });
  }
  if (item.payment_type === "cash" && item.purchaser_id != null) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["purchaser_id"],
      message: "purchaser_id must be null for cash sales (Naqad)",
    });
  }
});

const billSalesSchema = z.object({
  sales: z.array(z.object({
    purchaser_id: idSchema.nullable(),
    bill_item_id: idSchema,
    product_id: idSchema,
    quantity: quantitySchema,
    rate: rateSchema,
  }).strict()).default([]),
}).strict();

module.exports = {
  billSalesSchema,
  idSchema,
  directionSchema,
  createBillSchema,
  updateBillSchema,
  listBillsQuerySchema,
  createItemSchema,
  updateItemSchema,
  createIncomingItemSchema,
  updateIncomingItemSchema,
  updateInayatSchema,
  applyInayatSchema,
  createBillDeductionSchema,
  updateBillDeductionSchema,
  voidBillSchema,
};
