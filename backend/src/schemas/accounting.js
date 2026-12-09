const { z } = require("zod");
const { dateSchema } = require("./common");

const dateRangeQuerySchema = z.object({
  from: dateSchema.optional(),
  to: dateSchema.optional(),
});

const trialBalanceQuerySchema = z.object({
  as_of: dateSchema.optional(),
});

module.exports = { dateRangeQuerySchema, trialBalanceQuerySchema };
