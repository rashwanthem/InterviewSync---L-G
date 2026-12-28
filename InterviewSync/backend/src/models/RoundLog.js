const mongoose = require('mongoose');
const { ROUNDS } = require('../constants/domain');

const roundLogSchema = new mongoose.Schema(
  {
    candidateId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'CandidateProfile',
      required: true,
      index: true,
    },
    interviewId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Interview',
      default: null,
    },
    round: {
      type: String,
      enum: Object.values(ROUNDS),
      required: true,
    },
    eventType: { type: String, required: true, trim: true },
    summary: { type: String, required: true, trim: true },
    verdict: { type: String, default: '' },
    actorName: { type: String, default: 'System', trim: true },
    actorRole: { type: String, default: 'SYSTEM', trim: true },
    metadata: { type: mongoose.Schema.Types.Mixed, default: () => ({}) },
  },
  { timestamps: true }
);

roundLogSchema.index({ candidateId: 1, createdAt: -1 });

module.exports = mongoose.model('RoundLog', roundLogSchema);
