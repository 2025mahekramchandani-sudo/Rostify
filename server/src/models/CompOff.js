const mongoose = require('mongoose');

const compOffSchema = new mongoose.Schema(
  {
    employee: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', required: true, index: true },
    earnedOn: { type: String, required: true },
    days: { type: Number, default: 1, min: 0.5 },
    expiresOn: { type: String, default: null },
    status: { type: String, enum: ['available', 'used', 'expired'], default: 'available' },
    usedOn: { type: String, default: null },
    note: { type: String, default: '' },
    leaveRequest: { type: mongoose.Schema.Types.ObjectId, ref: 'LeaveRequest', default: null },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

module.exports = mongoose.model('CompOff', compOffSchema);
