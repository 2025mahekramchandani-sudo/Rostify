const mongoose = require('mongoose');

const auditSchema = new mongoose.Schema(
  {
    actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    actorName: { type: String, default: 'System' },
    actorRole: { type: String, default: 'system' },
    action: { type: String, required: true },
    entityType: { type: String, required: true },
    entityId: { type: String, default: '' },
    entityLabel: { type: String, default: '' },
    before: { type: Object, default: null },
    after: { type: Object, default: null },
    meta: { type: Object, default: {} },
    roster: { type: mongoose.Schema.Types.ObjectId, ref: 'Roster', default: null },
    ip: { type: String, default: '' },
  },
  { timestamps: true }
);

auditSchema.index({ createdAt: -1 });

module.exports = mongoose.model('AuditLog', auditSchema);
