const { z } = require("zod");
const { dateSchema } = require("./common");

const reportSettingsSchema = z.object({
  cycle_start_weekday: z.number().int().min(0).max(6),
});

const dailySalesQuerySchema = z
  .object({
    date: dateSchema.optional(),
    from: dateSchema.optional(),
    to: dateSchema.optional(),
  })
  .superRefine((query, context) => {
    if (query.date && (query.from || query.to)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["date"],
        message: "Use date or from/to, not both",
      });
    }
  });

module.exports = { reportSettingsSchema, dailySalesQuerySchema };
