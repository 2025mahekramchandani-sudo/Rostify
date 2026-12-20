const mongoose = require('mongoose');

const allocationSchema = new mongoose.Schema(
  {
    employee: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', required: true, index: true },
    brand: { type: mongoose.Schema.Types.ObjectId, ref: 'Brand', required: true, index: true },
    process: { type: mongoose.Schema.Types.ObjectId, ref: 'Process', required: true, index: true },
    // Units consumed from the employee's daily capacity by one day of this process.
    workloadUnits: { type: Number, default: null, min: 1 },
    effectiveFrom: { type: String, default: '2000-01-01' },
    effectiveTo: { type: String, default: null },
    status: { type: String, enum: ['active', 'inactive'], default: 'active' },
    isPrimary: { type: Boolean, default: false },
    note: { type: String, default: '' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

allocationSchema.index({ employee: 1, process: 1, status: 1 });

module.exports = mongoose.model('ResourceAllocation', allocationSchema);
