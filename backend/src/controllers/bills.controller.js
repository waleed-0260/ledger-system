const { asyncHandler } = require("../lib/async");
const { parse } = require("../lib/validate");
const { getActor } = require("../db");
const { conflict } = require("../lib/errors");
const service = require("../services/bills.service");
const {
  idSchema,
  billSalesSchema,
  createBillSchema,
  updateBillSchema,
  listBillsQuerySchema,
  createIncomingItemSchema,
  updateIncomingItemSchema,
  createItemSchema,
  updateItemSchema,
  updateInayatSchema,
  applyInayatSchema,
  createBillDeductionSchema,
  updateBillDeductionSchema,
  voidBillSchema,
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

const purchaserSummary = asyncHandler(async (req, res) => {
  const id = parse(idSchema, req.params.id);
  res.json(await service.purchaserSummary(id));
});

const create = asyncHandler(async (req, res) => {
  const body = parse(createBillSchema, req.body);
  const bill = await service.create(body, getActor(req));
  res.status(201).json(bill);
});

const update = asyncHandler(async (req, res) => {
  const id = parse(idSchema, req.params.id);

  const allowed = new Set([
    "bill_date",
    "notes",
    "direction",
    "inayat_sale_enabled",
    "laaga_enabled",
    "laaga_rate",
    "laaga_unit",
    "laaga_amount",
    "purchaser_id",
  ]);
  const extra = Object.keys(req.body ?? {}).filter((key) => !allowed.has(key));
  if (extra.length > 0) {
    throw conflict("Only bill fields can be updated", {
      fields: extra,
    });
  }

  const body = parse(updateBillSchema, req.body);
  res.json(await service.update(id, body, getActor(req)));
});

const cancel = asyncHandler(async (req, res) => {
  const id = parse(idSchema, req.params.id);
  res.json(await service.cancel(id, getActor(req)));
});

const addIncomingItem = asyncHandler(async (req, res) => {
  const billId = parse(idSchema, req.params.id);
  const body = parse(createIncomingItemSchema, req.body);
  res.status(201).json(await service.addIncomingItem(billId, body, getActor(req)));
});

const updateIncomingItem = asyncHandler(async (req, res) => {
  const billId = parse(idSchema, req.params.id);
  const itemId = parse(idSchema, req.params.itemId);
  const body = parse(updateIncomingItemSchema, req.body);
  res.json(await service.updateIncomingItem(billId, itemId, body, getActor(req)));
});

const deleteIncomingItem = asyncHandler(async (req, res) => {
  const billId = parse(idSchema, req.params.id);
  const itemId = parse(idSchema, req.params.itemId);
  res.json(await service.deleteIncomingItem(billId, itemId, getActor(req)));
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

const addDeduction = asyncHandler(async (req, res) => {
  const billId = parse(idSchema, req.params.id);
  const body = parse(createBillDeductionSchema, req.body);
  res
    .status(201)
    .json(await service.addDeduction(billId, body, getActor(req)));
});

const updateDeduction = asyncHandler(async (req, res) => {
  const billId = parse(idSchema, req.params.id);
  const deductionId = parse(idSchema, req.params.deductionId);
  const body = parse(updateBillDeductionSchema, req.body);
  res.json(
    await service.updateDeduction(billId, deductionId, body, getActor(req))
  );
});

const deleteDeduction = asyncHandler(async (req, res) => {
  const billId = parse(idSchema, req.params.id);
  const deductionId = parse(idSchema, req.params.deductionId);
  res.json(await service.deleteDeduction(billId, deductionId, getActor(req)));
});

const recalculate = asyncHandler(async (req, res) => {
  const id = parse(idSchema, req.params.id);
  res.json(await service.recalculate(id, getActor(req)));
});

const postingPreview = asyncHandler(async (req, res) => {
  const id = parse(idSchema, req.params.id);
  const { sales } = parse(billSalesSchema, req.body ?? {});
  res.json(await service.postingPreview(id, sales));
});

const confirm = asyncHandler(async (req, res) => {
  const id = parse(idSchema, req.params.id);
  const { sales } = parse(billSalesSchema, req.body ?? {});
  res.json(await service.confirm(id, getActor(req), sales));
});

const voidBill = asyncHandler(async (req, res) => {
  const id = parse(idSchema, req.params.id);
  const body = parse(voidBillSchema, req.body);
  res.json(await service.voidBill(id, body.reason, getActor(req)));
});

const history = asyncHandler(async (req, res) => {
  const id = parse(idSchema, req.params.id);
  res.json(await service.history(id));
});

const inayatReport = asyncHandler(async (req, res) => {
  const report = await service.inayatReport({
    from: req.query.from || null,
    to: req.query.to || null,
    traderId: req.query.trader_id || null,
    includeCancelled: req.query.include_cancelled === "true",
  });
  if (req.query.format === "csv") {
    const lines = [
      "bill_no,date,trader,actual,inayat,displayed,status",
      ...report.bills.map((row) =>
        [
          row.bill_no,
          row.bill_date,
          row.trader_name,
          row.actual_total,
          row.inayat_total,
          row.displayed_total,
          row.status,
        ].join(",")
      ),
    ];
    res.setHeader("Content-Type", "text/csv");
    return res.send(lines.join("\n"));
  }
  res.json(report);
});

const updateInayat = asyncHandler(async (req, res) => {
  const id = parse(idSchema, req.params.id);
  const body = parse(updateInayatSchema, req.body);
  res.json(await service.updateInayat(id, body, getActor(req)));
});

const applyInayat = asyncHandler(async (req, res) => {
  const id = parse(idSchema, req.params.id);
  const body = parse(applyInayatSchema, req.body);
  res.json(await service.applyInayatToAll(id, body, getActor(req)));
});

const previewInayat = asyncHandler(async (req, res) => {
  const id = parse(idSchema, req.params.id);
  const body = parse(applyInayatSchema, req.body);
  res.json(await service.previewInayat(id, body));
});

const printBill = asyncHandler(async (req, res) => {
  const id = parse(idSchema, req.params.id);
  res.json(await service.printBill(id));
});

module.exports = {
  list,
  get,
  purchaserSummary,
  create,
  update,
  cancel,
  addIncomingItem,
  updateIncomingItem,
  deleteIncomingItem,
  addItem,
  updateItem,
  deleteItem,
  addDeduction,
  updateDeduction,
  deleteDeduction,
  recalculate,
  postingPreview,
  confirm,
  voidBill,
  history,
  inayatReport,
  updateInayat,
  applyInayat,
  previewInayat,
  printBill,
};
