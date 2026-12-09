// Append-only audit trail helper. Always call this with the same transaction
// client (tx) as the write it records so both commit or roll back together.
async function writeAudit(
  tx,
  { entityType, entityId, action, oldData = null, newData = null, actorId = null }
) {
  await tx.$executeRawUnsafe(
    `INSERT INTO audit_log (entity_type, entity_id, action, old_data, new_data, actor_id)
     VALUES ($1, $2::bigint, $3, $4::jsonb, $5::jsonb, $6::bigint)`,
    entityType,
    String(entityId),
    action,
    oldData == null ? null : JSON.stringify(oldData),
    newData == null ? null : JSON.stringify(newData),
    actorId == null ? null : String(actorId)
  );
}

module.exports = { writeAudit };
