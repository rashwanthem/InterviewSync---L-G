const mongoose = require('mongoose');
const { ROUNDS } = require('../constants/domain');

const interviewerProfileSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
    },
    fullName: { type: String, required: true, trim: true },
    email: { type: String, required: true, lowercase: true, trim: true, unique: true },
    floor: { type: Number, required: true, min: 1 },
    cabin: { type: String, required: true, trim: true },
    preferredStacks: { type: [String], default: [] },
    eligibleRounds: {
      type: [String],
      enum: Object.values(ROUNDS),
      default: [ROUNDS.TECH_1],
    },
    isCurrentlyFree: { type: Boolean, default: true, index: true },
    emergencyMode: { type: Boolean, default: false, index: true },
    emergencyReason: { type: String, default: '' },
    activeInterviewId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Interview',
      default: null,
    },
    defaultRoomId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Room',
      default: null,
    },
  },
  { timestamps: true }
);

interviewerProfileSchema.index({ isCurrentlyFree: 1, emergencyMode: 1, eligibleRounds: 1 });

module.exports = mongoose.model('InterviewerProfile', interviewerProfileSchema);
