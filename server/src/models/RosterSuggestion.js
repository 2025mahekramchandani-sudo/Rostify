const mongoose = require('mongoose');

const suggestionSchema = new mongoose.Schema(
  {
    roster: { type: mongoose.Schema.Types.ObjectId, ref: 'Roster', required: true, index: true },
    date: { type: String, default: '' },
    employee: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', default: null },
    type: { type: String, enum: ['swap', 'off', 'assignment', 'coverage', 'other'], default: 'other' },
    message: { type: String, required: true },
    status: { type: String, enum: ['pending', 'accepted', 'rejected'], default: 'pending' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    createdByName: { type: String, default: '' },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    reviewNote: { type: String, default: '' },
  },
  { timestamps: true }
);

module.exports = mongoose.model('RosterSuggestion', suggestionSchema);
