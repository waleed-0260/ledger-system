const { asyncHandler } = require("../lib/async");
const { parse } = require("../lib/validate");
const { listHistoryQuerySchema } = require("../schemas/history");
const service = require("../services/history.service");

const list = asyncHandler(async (req, res) => {
  const query = parse(listHistoryQuerySchema, req.query);
  res.json(await service.listHistory(query));
});

module.exports = { list };
