const mongoose = require('mongoose');

const podSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    lead: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', default: null },
    description: { type: String, default: '' },
    status: { type: String, enum: ['active', 'inactive'], default: 'active' },
    focus: { type: String, default: '' },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Pod', podSchema);
