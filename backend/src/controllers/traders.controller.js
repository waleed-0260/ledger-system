const { asyncHandler } = require("../lib/async");
const { parse } = require("../lib/validate");
const { getActor } = require("../db");
const service = require("../services/traders.service");
const {
  createTraderSchema,
  updateTraderSchema,
  listTradersQuerySchema,
} = require("../schemas/traders");
const { idSchema } = require("../schemas/common");

const list = asyncHandler(async (req, res) => {
  const query = parse(listTradersQuerySchema, req.query);
  const active =
    query.active === "true" ? true : query.active === "false" ? false : undefined;
  const result = await service.list({
    search: query.search,
    active,
    page: query.page,
    limit: query.limit,
  });
  res.json(result);
});

const get = asyncHandler(async (req, res) => {
  const id = parse(idSchema, req.params.id);
  res.json(await service.get(id));
});

const create = asyncHandler(async (req, res) => {
  const body = parse(createTraderSchema, req.body);
  const trader = await service.create(body, getActor(req));
  res.status(201).json(trader);
});

const update = asyncHandler(async (req, res) => {
  const id = parse(idSchema, req.params.id);
  const body = parse(updateTraderSchema, req.body);
  res.json(await service.update(id, body, getActor(req)));
});

module.exports = { list, get, create, update };
