const mongoose = require('mongoose');

const processSchema = new mongoose.Schema(
  {
    brand: { type: mongoose.Schema.Types.ObjectId, ref: 'Brand', required: true, index: true },
    code: { type: String, required: true, uppercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    description: { type: String, default: '' },
    status: { type: String, enum: ['active', 'inactive'], default: 'active' },
    // Process-level calendar. Effective operating day = brand day AND process day.
    operatingDays: { type: [Number], default: [0, 1, 2, 3, 4, 5, 6] },
    closedOnPublicHolidays: { type: Boolean, default: true },
    minStaffing: { type: Number, default: 1, min: 0 },
    // Optional weekday override, keys "0".."6".
    minStaffingByDay: { type: Object, default: {} },
    skillsRequired: { type: [String], default: [] },
    workloadUnits: { type: Number, default: 4, min: 1 },
    shiftStart: { type: String, default: '' },
    shiftEnd: { type: String, default: '' },
    sla: { type: String, default: '' },
  },
  { timestamps: true }
);

processSchema.index({ brand: 1, code: 1 }, { unique: true });

processSchema.methods.staffingFor = function staffingFor(weekday) {
  const override = this.minStaffingByDay?.[String(weekday)];
  return Number.isFinite(Number(override)) ? Number(override) : this.minStaffing;
};

module.exports = mongoose.model('Process', processSchema);
