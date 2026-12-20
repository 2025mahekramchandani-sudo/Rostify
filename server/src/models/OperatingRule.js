const mongoose = require('mongoose');

const ruleSchema = new mongoose.Schema(
  {
    key: { type: String, default: 'default', unique: true },
    orgName: { type: String, default: 'RostIfy' },
    timezone: { type: String, default: 'Asia/Kolkata' },
    defaultMaxDailyWorkload: { type: Number, default: 8, min: 1 },
    workdayUnits: { type: Number, default: 4, min: 1 },
    minWeeklyOffs: { type: Number, default: 1, min: 0, max: 3 },
    maxConsecutiveWorkingDays: { type: Number, default: 6, min: 1 },
    blockPublishOnCritical: { type: Boolean, default: true },
    requireSkillMatch: { type: Boolean, default: true },
    allowMultipleProcessesPerDay: { type: Boolean, default: true },
    fairnessTolerancePct: { type: Number, default: 25, min: 0 },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

ruleSchema.statics.get = async function get() {
  let rules = await this.findOne({ key: 'default' });
  if (!rules) rules = await this.create({ key: 'default' });
  return rules;
};

module.exports = mongoose.model('OperatingRule', ruleSchema);
