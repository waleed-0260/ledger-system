const { prisma } = require("../db");
const repo = require("../repositories/traders.repo");
const { writeAudit } = require("../lib/audit");
const { badRequest, notFound, conflict } = require("../lib/errors");

function textOrNull(value) {
  if (value == null) return null;
  const trimmed = String(value).trim();
  return trimmed === "" ? null : trimmed;
}

function normalizePhone(value) {
  if (value == null) return null;
  const raw = String(value).trim();
  if (!raw) return null;
  const hasPlus = raw.startsWith("+");
  const digits = raw.replace(/\D/g, "");
  if (!digits) return null;
  return `${hasPlus ? "+" : ""}${digits}`;
}

async function list({ search, active, page, limit }) {
  const result = await repo.list(prisma, {
    search: search && search.trim() ? search.trim() : undefined,
    active,
    page,
    limit,
  });
  return { ...result, page, limit };
}

async function get(id) {
  const trader = await repo.findById(prisma, id);
  if (!trader) throw notFound("trader not found");
  return trader;
}

async function create(payload, actorId) {
  const name = payload.name.trim();
  const phone = normalizePhone(payload.phone);

  return prisma.$transaction(
    async (tx) => {
      if (phone && !payload.allow_duplicate_phone) {
        const existing = await repo.findActiveByPhone(tx, phone);
        if (existing) {
          throw conflict("A trader with this phone already exists", {
            existing,
          });
        }
      }

      const trader = await repo.insert(tx, {
        name,
        marka: textOrNull(payload.marka),
        phone,
        city: textOrNull(payload.city),
        address: textOrNull(payload.address),
        notes: textOrNull(payload.notes),
      });

      await writeAudit(tx, {
        entityType: "trader",
        entityId: trader.id,
        action: "create",
        newData: trader,
        actorId,
      });

      return trader;
    },
    { maxWait: 10000, timeout: 30000 }
  );
}

async function update(id, payload, actorId) {
  return prisma.$transaction(
    async (tx) => {
      const old = await repo.findById(tx, id);
      if (!old) throw notFound("trader not found");

      const fields = {};
      if (payload.name !== undefined) fields.name = payload.name.trim();
      if (payload.marka !== undefined) fields.marka = textOrNull(payload.marka);
      if (payload.phone !== undefined) fields.phone = normalizePhone(payload.phone);
      if (payload.city !== undefined) fields.city = textOrNull(payload.city);
      if (payload.address !== undefined) fields.address = textOrNull(payload.address);
      if (payload.notes !== undefined) fields.notes = textOrNull(payload.notes);
      if (payload.is_active !== undefined) fields.is_active = payload.is_active;

      if (Object.keys(fields).length === 0) {
        throw badRequest("no valid fields to update");
      }

      const updated = await repo.update(tx, id, fields);

      await writeAudit(tx, {
        entityType: "trader",
        entityId: id,
        action: "update",
        oldData: old,
        newData: updated,
        actorId,
      });

      return updated;
    },
    { maxWait: 10000, timeout: 30000 }
  );
}

module.exports = { list, get, create, update };
