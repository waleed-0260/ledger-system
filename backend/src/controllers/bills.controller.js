const { asyncHandler } = require("../lib/async");
const { parse } = require("../lib/validate");
const { getActor } = require("../db");
const { conflict } = require("../lib/errors");
const service = require("../services/bills.service");
const {
  idSchema,
  createBillSchema,
  updateBillSchema,
  listBillsQuerySchema,
  createItemSchema,
  updateItemSchema,
} = require("../schemas/bills");

const list = asyncHandler(async (req, res) => {
  const query = parse(listBillsQuerySchema, req.query);
  const result = await service.list(query);
  res.json(result);
});

const get = asyncHandler(async (req, res) => {
  const id = parse(idSchema, req.params.id);
  res.json(await service.get(id));
});

const create = asyncHandler(async (req, res) => {
  const body = parse(createBillSchema, req.body);
  const bill = await service.create(body, getActor(req));
  res.status(201).json(bill);
});

const update = asyncHandler(async (req, res) => {
  const id = parse(idSchema, req.params.id);

  const allowed = new Set(["bill_date", "notes"]);
  const extra = Object.keys(req.body ?? {}).filter((key) => !allowed.has(key));
  if (extra.length > 0) {
    throw conflict("Only bill_date and notes can be updated", { fields: extra });
  }

  const body = parse(updateBillSchema, req.body);
  res.json(await service.update(id, body, getActor(req)));
});

const cancel = asyncHandler(async (req, res) => {
  const id = parse(idSchema, req.params.id);
  res.json(await service.cancel(id, getActor(req)));
});

const addItem = asyncHandler(async (req, res) => {
  const billId = parse(idSchema, req.params.id);
  const body = parse(createItemSchema, req.body);
  res.status(201).json(await service.addItem(billId, body, getActor(req)));
});

const updateItem = asyncHandler(async (req, res) => {
  const billId = parse(idSchema, req.params.id);
  const itemId = parse(idSchema, req.params.itemId);
  const body = parse(updateItemSchema, req.body);
  res.json(await service.updateItem(billId, itemId, body, getActor(req)));
});

const deleteItem = asyncHandler(async (req, res) => {
  const billId = parse(idSchema, req.params.id);
  const itemId = parse(idSchema, req.params.itemId);
  res.json(await service.deleteItem(billId, itemId, getActor(req)));
});

const recalculate = asyncHandler(async (req, res) => {
  const id = parse(idSchema, req.params.id);
  res.json(await service.recalculate(id, getActor(req)));
});

module.exports = {
  list,
  get,
  create,
  update,
  cancel,
  addItem,
  updateItem,
  deleteItem,
  recalculate,
};
