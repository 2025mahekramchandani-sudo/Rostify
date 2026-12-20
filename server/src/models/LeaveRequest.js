const mongoose = require('mongoose');

const leaveSchema = new mongoose.Schema(
  {
    employee: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', required: true, index: true },
    leaveType: {
      type: String,
      enum: ['Casual Leave', 'Sick Leave', 'Earned Leave', 'Comp Off', 'Unpaid Leave'],
      default: 'Casual Leave',
    },
    startDate: { type: String, required: true },
    endDate: { type: String, required: true },
    days: { type: Number, required: true, min: 1 },
    reason: { type: String, default: '' },
    status: {
      type: String,
      enum: ['pending', 'approved', 'rejected', 'cancelled'],
      default: 'pending',
      index: true,
    },
    requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    decidedAt: { type: Date, default: null },
    decisionNote: { type: String, default: '' },
    // Impact analysis captured when a leave is approved.
    impact: {
      roster: { type: mongoose.Schema.Types.ObjectId, ref: 'Roster', default: null },
      affectedDates: { type: [String], default: [] },
      affectedProcesses: { type: [String], default: [] },
      gapsCreated: { type: Number, default: 0 },
      summary: { type: String, default: '' },
    },
  },
  { timestamps: true }
);

leaveSchema.index({ startDate: 1, endDate: 1 });

module.exports = mongoose.model('LeaveRequest', leaveSchema);
