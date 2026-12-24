const { asyncHandler } = require("../lib/async");
const { parse } = require("../lib/validate");
const { getActor } = require("../db");
const { idSchema } = require("../schemas/common");
const {
  traderPaymentSchema,
  recordPaymentSchema,
  reversePaymentSchema,
  dueDateSchema,
} = require("../schemas/payments");
const service = require("../services/payments.service");

const listForBill = asyncHandler(async (req, res) => {
  const billId = parse(idSchema, req.params.id);
  res.json(await service.listForBill(billId));
});

const record = asyncHandler(async (req, res) => {
  const billId = parse(idSchema, req.params.id);
  const body = parse(recordPaymentSchema, req.body);
  const result = await service.record(billId, body, getActor(req));
  res.status(result.idempotent_replay ? 200 : 201).json(result);
});

const get = asyncHandler(async (req, res) => {
  const paymentId = parse(idSchema, req.params.id);
  res.json(await service.get(paymentId));
});

const reverse = asyncHandler(async (req, res) => {
  const paymentId = parse(idSchema, req.params.id);
  const body = parse(reversePaymentSchema, req.body);
  res.json(await service.reverse(paymentId, body.reason, getActor(req)));
});

const setDueDate = asyncHandler(async (req, res) => {
  const billId = parse(idSchema, req.params.id);
  const body = parse(dueDateSchema, req.body);
  res.json(await service.setDueDate(billId, body.due_date, getActor(req)));
});

const openTraderBills = asyncHandler(async (req, res) => {
  res.json(await service.openTraderBills(parse(idSchema, req.params.id)));
});

const recordTraderPayment = asyncHandler(async (req, res) => {
  const result = await service.recordTraderPayment(
    parse(idSchema, req.params.id), parse(traderPaymentSchema, req.body), getActor(req)
  );
  res.status(result.idempotent_replay ? 200 : 201).json(result);
});

module.exports = { openTraderBills, recordTraderPayment, listForBill, record, get, reverse, setDueDate };
