const AuditLog = require('../models/AuditLog');

/** Records an operational change. Never used for simulation previews. */
async function record({ actor, actorName, action, entityType, entityId = '', entityLabel = '', before = null, after = null, meta = {}, roster = null, ip = '' }) {
  return AuditLog.create({
    actor: actor?._id || actor?.id || null,
    actorName: actor?.name || actorName || 'System',
    actorRole: actor?.role || 'system',
    action,
    entityType,
    entityId: String(entityId || ''),
    entityLabel,
    before,
    after,
    meta,
    roster,
    ip,
  });
}

module.exports = { record };
