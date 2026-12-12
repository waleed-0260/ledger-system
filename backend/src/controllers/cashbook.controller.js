const { asyncHandler } = require("../lib/async");
const { parse } = require("../lib/validate");
const { cashBookQuerySchema } = require("../schemas/cashbook");
const service = require("../services/cashbook.service");

const get = asyncHandler(async (req, res) => {
  const query = parse(cashBookQuerySchema, req.query);
  res.json(await service.cashBook(query));
});

module.exports = { get };
