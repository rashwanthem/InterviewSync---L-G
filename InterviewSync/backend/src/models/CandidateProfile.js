const mongoose = require('mongoose');
const { ROUNDS, CANDIDATE_STATUS, RESULT_VISIBILITY } = require('../constants/domain');

const linksSchema = new mongoose.Schema(
  {
    linkedin: { type: String, default: '', trim: true },
    leetcode: { type: String, default: '', trim: true },
    github: { type: String, default: '', trim: true },
    portfolio: { type: String, default: '', trim: true },
  },
  { _id: false }
);

const candidateProfileSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
    },
    fullName: { type: String, required: true, trim: true },
    email: { type: String, required: true, lowercase: true, trim: true, index: true },
    phone: { type: String, default: '', trim: true, index: true },
    collegeName: { type: String, default: '', trim: true },
    primaryTechStack: { type: [String], default: [] },
    secondaryTechStack: { type: [String], default: [] },
    experienceYears: { type: Number, default: 0, min: 0 },
    links: { type: linksSchema, default: () => ({}) },
    currentRound: {
      type: String,
      enum: Object.values(ROUNDS),
      default: ROUNDS.TECH_1,
      index: true,
    },
    status: {
      type: String,
      enum: Object.values(CANDIDATE_STATUS),
      default: CANDIDATE_STATUS.WAITING,
      index: true,
    },
    queuePosition: { type: Number, default: null },
    queueEnteredAt: { type: Date, default: Date.now, index: true },
    assignedInterviewId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Interview',
      default: null,
    },
    assignedRoomId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Room',
      default: null,
    },
    assignedFloor: { type: Number, default: null },
    assignedCabin: { type: String, default: '' },
    delayGraceUntil: { type: Date, default: null },
    isDuplicateFlag: { type: Boolean, default: false, index: true },
    duplicateReasons: { type: [String], default: [] },
    resultVisibility: {
      type: String,
      enum: Object.values(RESULT_VISIBILITY),
      default: RESULT_VISIBILITY.HIDDEN,
      index: true,
    },
    resultReleasedAt: { type: Date, default: null },
    resultReleasedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    notes: { type: String, default: '', trim: true },
  },
  { timestamps: true }
);

candidateProfileSchema.index({ status: 1, currentRound: 1, queueEnteredAt: 1 });

module.exports = mongoose.model('CandidateProfile', candidateProfileSchema);
