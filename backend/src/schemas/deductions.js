const { z } = require("zod");
const { idSchema } = require("./common");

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

const directionSchema = z.enum([
  "payable_to_trader",
  "receivable_from_trader",
]);
const calcMethodSchema = z.enum(["fixed", "percent"]);
const defaultValueSchema = decimal(10, 4, "default_value");

const listDeductionTypesQuerySchema = z.object({
  direction: directionSchema.optional(),
  active: z.enum(["true", "false"]).optional(),
});

const createDeductionTypeSchema = z.object({
  name: z.string().trim().min(1, "name is required"),
  direction: directionSchema,
  account_id: idSchema,
  default_calc_method: calcMethodSchema.default("fixed"),
  default_value: defaultValueSchema.nullable().optional(),
});

const updateDeductionTypeSchema = z.object({
  name: z.string().trim().min(1, "name is required").optional(),
  account_id: idSchema.optional(),
  default_calc_method: calcMethodSchema.optional(),
  default_value: defaultValueSchema.nullable().optional(),
  is_active: z.boolean().optional(),
});

module.exports = {
  listDeductionTypesQuerySchema,
  createDeductionTypeSchema,
  updateDeductionTypeSchema,
};
