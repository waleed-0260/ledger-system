const { z } = require("zod");
const {
  dateSchema,
  pageSchema,
  limitSchema,
  idSchema,
} = require("./common");

const directionSchema = z.enum([
  "payable_to_trader",
  "receivable_from_trader",
]);

const dueStatusSchema = z.enum([
  "open",
  "partial",
  "settled",
  "void",
  "overdue",
]);

const listDuesQuerySchema = z.object({
  trader_id: idSchema.optional(),
  direction: directionSchema.optional(),
  status: dueStatusSchema.optional(),
  from: dateSchema.optional(),
  to: dateSchema.optional(),
  search: z.string().trim().max(200).optional(),
  page: pageSchema,
  limit: limitSchema,
});

const summaryQuerySchema = listDuesQuerySchema.omit({
  page: true,
  limit: true,
});

module.exports = { listDuesQuerySchema, summaryQuerySchema };
