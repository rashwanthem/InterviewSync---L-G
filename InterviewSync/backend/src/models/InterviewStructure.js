const mongoose = require('mongoose');
const { ROUND_TYPES } = require('../constants/domain');

const structureRoundSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, uppercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    type: { type: String, enum: Object.values(ROUND_TYPES), required: true },
    order: { type: Number, required: true, min: 1 },
  },
  { _id: false }
);

const interviewStructureSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    description: { type: String, default: '', trim: true },
    rounds: {
      type: [structureRoundSchema],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length >= 1,
        message: 'Interview structure must contain at least one round.',
      },
    },
    isActive: { type: Boolean, default: false, index: true },
    isLocked: { type: Boolean, default: false },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    activatedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

// Enforce strictly at most ONE active interview structure across the entire database.
interviewStructureSchema.index(
  { isActive: 1 },
  { unique: true, partialFilterExpression: { isActive: true }, name: 'uniq_single_active_structure' }
);

module.exports = mongoose.model('InterviewStructure', interviewStructureSchema);
