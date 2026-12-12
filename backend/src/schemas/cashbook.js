const { z } = require("zod");
const { dateSchema, pageSchema, limitSchema } = require("./common");

const cashBookQuerySchema = z.object({
  from: dateSchema.optional(),
  to: dateSchema.optional(),
  view: z.enum(["daily", "lines"]).default("daily"),
  page: pageSchema,
  limit: limitSchema,
});

module.exports = { cashBookQuerySchema };
