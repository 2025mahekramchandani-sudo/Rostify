const mongoose = require('mongoose');

const holidaySchema = new mongoose.Schema(
  {
    date: { type: String, required: true, index: true },
    name: { type: String, required: true },
    scope: { type: String, enum: ['global', 'brand', 'process'], default: 'global' },
    brand: { type: mongoose.Schema.Types.ObjectId, ref: 'Brand', default: null },
    process: { type: mongoose.Schema.Types.ObjectId, ref: 'Process', default: null },
    note: { type: String, default: '' },
  },
  { timestamps: true }
);

holidaySchema.index({ date: 1, scope: 1, brand: 1, process: 1 });

module.exports = mongoose.model('PublicHoliday', holidaySchema);
