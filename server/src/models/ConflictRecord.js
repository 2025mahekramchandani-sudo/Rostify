const mongoose = require('mongoose');

const conflictSchema = new mongoose.Schema(
  {
    roster: { type: mongoose.Schema.Types.ObjectId, ref: 'Roster', required: true, index: true },
    conflictId: { type: String, required: true },
    key: { type: String, required: true },
    type: {
      type: String,
      enum: [
        'coverage_gap',
        'no_coverage',
        'leave_conflict',
        'unavailable_conflict',
        'inactive_employee',
        'missing_allocation',
        'capacity_exceeded',
        'duplicate_assignment',
        'skill_mismatch',
        'holiday_assignment',
        'weekly_off_gap',
        'consecutive_days',
        'load_imbalance',
        'unresolved_staffing',
        'calendar_conflict',
        'invalid_allocation',
      ],
      required: true,
    },
    severity: { type: String, enum: ['critical', 'warning', 'info'], required: true },
    date: { type: String, default: '' },
    employee: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', default: null },
    brand: { type: mongoose.Schema.Types.ObjectId, ref: 'Brand', default: null },
    process: { type: mongoose.Schema.Types.ObjectId, ref: 'Process', default: null },
    message: { type: String, required: true },
    explanation: { type: String, default: '' },
    suggestion: { type: String, default: '' },
    status: { type: String, enum: ['open', 'resolved', 'acknowledged'], default: 'open' },
    meta: { type: Object, default: {} },
    detectedAt: { type: Date, default: Date.now },
    resolvedAt: { type: Date, default: null },
    resolvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

conflictSchema.index({ roster: 1, status: 1, severity: 1 });
conflictSchema.index({ roster: 1, key: 1 }, { unique: true });

module.exports = mongoose.model('ConflictRecord', conflictSchema);
