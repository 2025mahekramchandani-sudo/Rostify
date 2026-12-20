const mongoose = require('mongoose');

const brandSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    description: { type: String, default: '' },
    status: { type: String, enum: ['active', 'inactive'], default: 'active' },
    resourceModel: { type: String, enum: ['single', 'multi'], default: 'single' },
    // Operating calendar: weekday numbers 0 (Sun) - 6 (Sat).
    operatingDays: { type: [Number], default: [0, 1, 2, 3, 4, 5, 6] },
    closedOnPublicHolidays: { type: Boolean, default: true },
    coverageNotes: { type: String, default: '' },
    priority: { type: String, enum: ['standard', 'priority', 'critical'], default: 'standard' },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Brand', brandSchema);
