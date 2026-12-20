const mongoose = require('mongoose');

const employeeSchema = new mongoose.Schema(
  {
    empId: { type: String, required: true, unique: true, uppercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    phone: { type: String, default: '' },
    designation: { type: String, required: true, trim: true },
    pod: { type: mongoose.Schema.Types.ObjectId, ref: 'Pod', default: null, index: true },
    skills: { type: [String], default: [] },
    status: { type: String, enum: ['active', 'inactive'], default: 'active' },
    isPodLead: { type: Boolean, default: false },
    weeklyOffDays: { type: [Number], default: [0] },
    maxDailyWorkload: { type: Number, default: 8, min: 1 },
    preferences: {
      notes: { type: String, default: '' },
      preferredProcesses: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Process' }],
      preferredShift: { type: String, default: 'General' },
    },
    availabilityNotes: { type: String, default: '' },
    joinedAt: { type: String, default: '' },
    // Derived from ResourceAllocation records (kept in sync by the allocation service).
    brands: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Brand' }],
    processes: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Process' }],
  },
  { timestamps: true }
);

employeeSchema.index({ name: 'text', empId: 'text' });

module.exports = mongoose.model('Employee', employeeSchema);
