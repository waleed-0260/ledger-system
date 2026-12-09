const { asyncHandler } = require("../lib/async");
const { parse } = require("../lib/validate");
const { getActor } = require("../db");
const { idSchema } = require("../schemas/common");
const {
  listDeductionTypesQuerySchema,
  createDeductionTypeSchema,
  updateDeductionTypeSchema,
} = require("../schemas/deductions");
const service = require("../services/deductions.service");

const listTypes = asyncHandler(async (req, res) => {
  const query = parse(listDeductionTypesQuerySchema, req.query);
  const active =
    query.active === "true" ? true : query.active === "false" ? false : undefined;
  res.json(
    await service.listTypes({ direction: query.direction, active })
  );
});

const createType = asyncHandler(async (req, res) => {
  const body = parse(createDeductionTypeSchema, req.body);
  res.status(201).json(await service.createType(body, getActor(req)));
});

const updateType = asyncHandler(async (req, res) => {
  const id = parse(idSchema, req.params.id);
  const body = parse(updateDeductionTypeSchema, req.body);
  res.json(await service.updateType(id, body, getActor(req)));
});

const listAccounts = asyncHandler(async (_req, res) => {
  res.json(await service.listAccounts());
});

module.exports = { listTypes, createType, updateType, listAccounts };
