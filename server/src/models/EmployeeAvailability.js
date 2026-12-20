const mongoose = require('mongoose');

const availabilitySchema = new mongoose.Schema(
  {
    employee: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', required: true, index: true },
    date: { type: String, required: true },
    available: { type: Boolean, default: false },
    type: { type: String, enum: ['unavailable', 'available', 'weekly_off', 'comp_off'], default: 'unavailable' },
    reason: { type: String, default: '' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

availabilitySchema.index({ employee: 1, date: 1 }, { unique: true });

module.exports = mongoose.model('EmployeeAvailability', availabilitySchema);
