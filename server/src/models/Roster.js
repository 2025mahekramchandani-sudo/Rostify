const mongoose = require('mongoose');

const rosterSchema = new mongoose.Schema(
  {
    month: { type: String, required: true, index: true },
    version: { type: Number, default: 1 },
    status: { type: String, enum: ['draft', 'validated', 'published', 'archived'], default: 'draft' },
    generatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    generatedAt: { type: Date, default: Date.now },
    publishedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    publishedAt: { type: Date, default: null },
    notes: { type: String, default: '' },
    engineNotes: { type: [String], default: [] },
    summary: {
      employees: { type: Number, default: 0 },
      assignments: { type: Number, default: 0 },
      coveragePct: { type: Number, default: 0 },
      critical: { type: Number, default: 0 },
      warnings: { type: Number, default: 0 },
      unsatisfied: { type: Number, default: 0 },
      requiredShifts: { type: Number, default: 0 },
      filledShifts: { type: Number, default: 0 },
    },
    sourceSimulation: { type: mongoose.Schema.Types.ObjectId, ref: 'ScenarioSimulation', default: null },
    validatedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

rosterSchema.index({ month: 1, version: 1 }, { unique: true });

module.exports = mongoose.model('Roster', rosterSchema);
