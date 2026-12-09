const { prisma } = require("../db");
const repo = require("../repositories/history.repo");

const ENTITY_LABELS = {
  bill: "Bill",
  bill_item: "Bill item",
  bill_deduction: "Deduction",
  trader: "Trader",
  deduction_type: "Deduction type",
  journal_entry: "Journal entry",
  payment: "Payment",
};

const ACTION_LABELS = {
  create: "created",
  update: "updated",
  delete: "deleted",
  recalculate: "recalculated",
  cancel: "cancelled",
  confirm: "confirmed",
  void: "voided",
  post: "posted",
  reverse: "reversed",
};

function transactionType(entityType, action) {
  if (entityType === "journal_entry" && action === "post") {
    return "Journal posted";
  }
  if (entityType === "journal_entry" && action === "reverse") {
    return "Journal reversed";
  }
  if (entityType === "bill" && action === "confirm") return "Bill confirmed";
  if (entityType === "bill" && action === "void") return "Bill voided";
  if (entityType === "bill" && action === "cancel") return "Bill cancelled";
  if (entityType === "bill" && action === "recalculate") {
    return "Bill recalculated";
  }

  const entity = ENTITY_LABELS[entityType] ?? entityType;
  const verb = ACTION_LABELS[action] ?? action;
  return `${entity} ${verb}`;
}

function reference(row) {
  if (row.bill_no) return row.bill_no;
  if (row.entry_no) return row.entry_no;
  if (row.trader_code) return row.trader_code;
  return `${row.entity_type} #${row.entity_id}`;
}

function toFilters(query) {
  return {
    traderId: query.trader_id,
    entityType: query.entity_type || undefined,
    action: query.action || undefined,
    from: query.from,
    to: query.to,
    search: query.search || undefined,
    page: query.page ?? 1,
    limit: query.limit ?? 20,
  };
}

async function listHistory(query) {
  const filters = toFilters(query);
  const { rows, total } = await repo.list(prisma, filters);

  return {
    data: rows.map((row) => ({
      id: row.id,
      created_at: row.created_at,
      entity_type: row.entity_type,
      action: row.action,
      entity_id: row.entity_id,
      bill_id: row.bill_id,
      bill_no: row.bill_no,
      bill_date: row.bill_date,
      journal_entry_id: row.journal_entry_id,
      entry_no: row.entry_no,
      trader_id: row.trader_id,
      trader_code: row.trader_code,
      trader_name: row.trader_name,
      gross_amount: row.gross_amount,
      net_amount: row.net_amount,
      bill_status: row.bill_status,
      actor_id: row.actor_id,
      transaction_type: transactionType(row.entity_type, row.action),
      reference: reference(row),
      description: row.journal_description || row.reason || null,
    })),
    page: filters.page,
    limit: filters.limit,
    total,
  };
}

module.exports = { listHistory };
