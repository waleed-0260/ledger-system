const { asyncHandler } = require("../lib/async");
const { parse } = require("../lib/validate");
const {
  listDuesQuerySchema,
  summaryQuerySchema,
} = require("../schemas/dues");
const service = require("../services/dues.service");

const list = asyncHandler(async (req, res) => {
  const query = parse(listDuesQuerySchema, req.query);
  res.json(await service.listDues(query));
});

const summary = asyncHandler(async (req, res) => {
  const query = parse(summaryQuerySchema, req.query);
  res.json(await service.duesSummary(query));
});

module.exports = { list, summary };
