const { asyncHandler } = require("../lib/async");
const { parse } = require("../lib/validate");
const { getActor } = require("../db");
const service = require("../services/purchaserLedger.service");
const schemas = require("../schemas/purchasers");

const list = asyncHandler(async (req, res) => {
  const q = parse(schemas.purchaserListSchema, req.query);
  const active = q.active === "true" ? true : q.active === "false" ? false : undefined;
  res.json(await service.list({ ...q, active }));
});
const summary = asyncHandler(async (_req, res) => res.json(await service.summary()));
const create = asyncHandler(async (req, res) => {
  const result = await service.create(parse(schemas.createPurchaserSchema, req.body), getActor(req));
  if (result?.duplicate_warning) return res.status(409).json(result);
  res.status(201).json(result);
});
const get = asyncHandler(async (req, res) => res.json(await service.get(parse(schemas.idSchema, req.params.id))));
const details = asyncHandler(async (req, res) => res.json(await service.details(parse(schemas.idSchema, req.params.id), 20)));
const update = asyncHandler(async (req, res) => res.json(await service.update(
  parse(schemas.idSchema, req.params.id),
  parse(schemas.updatePurchaserSchema, req.body),
  getActor(req)
)));
const deactivate = asyncHandler(async (req, res) => res.json(await service.setActive(parse(schemas.idSchema, req.params.id), false, getActor(req))));
const reactivate = asyncHandler(async (req, res) => res.json(await service.setActive(parse(schemas.idSchema, req.params.id), true, getActor(req))));
const statement = asyncHandler(async (req, res) => res.json(await service.statement(
  parse(schemas.idSchema, req.params.id),
  parse(schemas.purchaserStatementSchema, req.query)
)));
const receipt = asyncHandler(async (req, res) => res.json(await service.receipt(
  parse(schemas.idSchema, req.params.id),
  parse(schemas.receiptSchema, req.body),
  getActor(req)
)));
const adjustment = asyncHandler(async (req, res) => res.json(await service.adjustment(
  parse(schemas.idSchema, req.params.id),
  parse(schemas.adjustmentSchema, req.body),
  getActor(req)
)));
const returnRefund = asyncHandler(async (req, res) => res.json(await service.returnRefund(
  parse(schemas.idSchema, req.params.id),
  parse(schemas.returnRefundSchema, req.body),
  getActor(req)
)));
const outstanding = asyncHandler(async (_req, res) => res.json(await service.outstanding()));
const recalculate = asyncHandler(async (req, res) => res.json(await service.recalculate(getActor(req))));

module.exports = { list, summary, create, get, details, update, deactivate, reactivate, statement, receipt, adjustment, returnRefund, outstanding, recalculate };
