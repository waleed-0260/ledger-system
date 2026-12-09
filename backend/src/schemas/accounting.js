const { z } = require("zod");
const {
  dateSchema,
  pageSchema,
  limitSchema,
} = require("./common");

const dateRangeQuerySchema = z.object({
  from: dateSchema.optional(),
  to: dateSchema.optional(),
});

const ledgerLimitSchema = z.coerce.number().int().min(1).max(200).default(50);

const ledgerQuerySchema = z.object({
  from: dateSchema.optional(),
  to: dateSchema.optional(),
  search: z.string().trim().max(200).optional(),
  page: pageSchema,
  limit: ledgerLimitSchema,
});

const trialBalanceQuerySchema = z.object({
  as_of: dateSchema.optional(),
});

module.exports = {
  dateRangeQuerySchema,
  ledgerQuerySchema,
  trialBalanceQuerySchema,
  pageSchema,
  limitSchema,
};
