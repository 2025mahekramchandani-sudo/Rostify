const mongoose = require('mongoose');

const entrySchema = new mongoose.Schema(
  {
    roster: { type: mongoose.Schema.Types.ObjectId, ref: 'Roster', required: true, index: true },
    date: { type: String, required: true },
    employee: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', required: true },
    status: {
      type: String,
      enum: ['working', 'weekly_off', 'leave', 'holiday', 'unassigned'],
      default: 'working',
    },
    brand: { type: mongoose.Schema.Types.ObjectId, ref: 'Brand', default: null },
    process: { type: mongoose.Schema.Types.ObjectId, ref: 'Process', default: null },
    workloadUnits: { type: Number, default: 0 },
    source: { type: String, enum: ['engine', 'manual', 'simulation', 'import'], default: 'engine' },
    note: { type: String, default: '' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

entrySchema.index({ roster: 1, date: 1 });
entrySchema.index({ roster: 1, employee: 1, date: 1 });
entrySchema.index({ roster: 1, process: 1, date: 1 });

module.exports = mongoose.model('RosterEntry', entrySchema);
