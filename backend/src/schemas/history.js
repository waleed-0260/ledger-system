const { z } = require("zod");
const {
  dateSchema,
  pageSchema,
  limitSchema,
  idSchema,
} = require("./common");

const listHistoryQuerySchema = z.object({
  trader_id: idSchema.optional(),
  entity_type: z.string().trim().max(50).optional(),
  action: z.string().trim().max(50).optional(),
  from: dateSchema.optional(),
  to: dateSchema.optional(),
  search: z.string().trim().max(200).optional(),
  page: pageSchema,
  limit: limitSchema,
});

module.exports = { listHistoryQuerySchema };
