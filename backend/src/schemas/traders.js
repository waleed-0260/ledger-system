const { z } = require("zod");
const { pageSchema, limitSchema } = require("./common");

const optionalText = z.string().nullable().optional();

const createTraderSchema = z.object({
  name: z.string().trim().min(1, "name is required"),
  marka: optionalText,
  phone: optionalText,
  city: optionalText,
  address: optionalText,
  notes: optionalText,
  allow_duplicate_phone: z.boolean().optional(),
});

const updateTraderSchema = z.object({
  name: z.string().trim().min(1, "name is required").optional(),
  marka: optionalText,
  phone: optionalText,
  city: optionalText,
  address: optionalText,
  notes: optionalText,
  is_active: z.boolean().optional(),
});

const listTradersQuerySchema = z.object({
  search: z.string().trim().optional(),
  active: z.enum(["true", "false"]).optional(),
  page: pageSchema,
  limit: limitSchema,
});

module.exports = {
  createTraderSchema,
  updateTraderSchema,
  listTradersQuerySchema,
};
