const { prisma } = require("../db");
const repo = require("../repositories/deductions.repo");
const { writeAudit } = require("../lib/audit");
const { badRequest, notFound, conflict } = require("../lib/errors");

const TX_OPTIONS = { maxWait: 10000, timeout: 30000 };

async function listTypes({ direction, active }) {
  return repo.listTypes(prisma, { direction, active });
}

async function listAccounts() {
  return repo.listAccounts(prisma);
}

async function createType(payload, actorId) {
  return prisma.$transaction(
    async (tx) => {
      const account = await repo.findAccount(tx, payload.account_id);
      if (!account) throw badRequest("account not found");
      if (!account.is_active) throw badRequest("account is inactive");

      const duplicate = await repo.findTypeByNameDirection(
        tx,
        payload.name,
        payload.direction
      );
      if (duplicate) {
        throw conflict("A deduction type with this name already exists for this direction");
      }

      const id = await repo.insertType(tx, {
        name: payload.name,
        direction: payload.direction,
        account_id: payload.account_id,
        default_calc_method: payload.default_calc_method,
        default_value:
          payload.default_value === undefined ? null : payload.default_value,
      });

      const created = await repo.findType(tx, id);

      await writeAudit(tx, {
        entityType: "deduction_type",
        entityId: id,
        action: "create",
        newData: created,
        actorId,
      });

      return created;
    },
    TX_OPTIONS
  );
}

async function updateType(id, payload, actorId) {
  return prisma.$transaction(
    async (tx) => {
      const old = await repo.findType(tx, id);
      if (!old) throw notFound("deduction type not found");

      const fields = {};
      if (payload.name !== undefined) fields.name = payload.name;
      if (payload.account_id !== undefined) {
        const account = await repo.findAccount(tx, payload.account_id);
        if (!account) throw badRequest("account not found");
        if (!account.is_active) throw badRequest("account is inactive");
        fields.account_id = payload.account_id;
      }
      if (payload.default_calc_method !== undefined) {
        fields.default_calc_method = payload.default_calc_method;
      }
      if (payload.default_value !== undefined) {
        fields.default_value = payload.default_value;
      }
      if (payload.is_active !== undefined) fields.is_active = payload.is_active;

      if (Object.keys(fields).length === 0) {
        throw badRequest("no valid fields to update");
      }

      if (fields.name !== undefined && fields.name !== old.name) {
        const duplicate = await repo.findTypeByNameDirection(
          tx,
          fields.name,
          old.direction
        );
        if (duplicate && duplicate.id !== old.id) {
          throw conflict(
            "A deduction type with this name already exists for this direction"
          );
        }
      }

      await repo.updateType(tx, id, fields);
      const updated = await repo.findType(tx, id);

      await writeAudit(tx, {
        entityType: "deduction_type",
        entityId: id,
        action: "update",
        oldData: old,
        newData: updated,
        actorId,
      });

      return updated;
    },
    TX_OPTIONS
  );
}

module.exports = { listTypes, listAccounts, createType, updateType };
