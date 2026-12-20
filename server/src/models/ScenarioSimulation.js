const mongoose = require('mongoose');

const scenarioSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    description: { type: String, default: '' },
    baseRoster: { type: mongoose.Schema.Types.ObjectId, ref: 'Roster', required: true },
    change: {
      type: { type: String, required: true },
      params: { type: Object, default: {} },
    },
    status: { type: String, enum: ['simulated', 'applied', 'discarded'], default: 'simulated' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    createdByName: { type: String, default: '' },
    result: { type: Object, default: null },
    appliedRoster: { type: mongoose.Schema.Types.ObjectId, ref: 'Roster', default: null },
  },
  { timestamps: true }
);

module.exports = mongoose.model('ScenarioSimulation', scenarioSchema);
