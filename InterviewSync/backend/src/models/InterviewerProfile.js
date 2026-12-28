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
    floor: { type: Number, default: null, min: 1 },
    wing: { type: String, enum: ['NORTH', 'SOUTH', ''], default: '' },
    cabin: { type: String, default: '', trim: true },
    homeFloor: { type: Number, default: null },
    homeWing: { type: String, enum: ['NORTH', 'SOUTH', ''], default: '' },
    homeCabin: { type: String, default: '', trim: true },
    preferredStacks: { type: [String], default: [] },
    eligibleRounds: {
      type: [String],
      enum: Object.values(ROUNDS),
      default: [],
    },
    isCurrentlyFree: { type: Boolean, default: true, index: true },
    unavailableForDay: { type: Boolean, default: false, index: true },
    unavailableForDayReason: { type: String, default: '' },
    savedAvailableSlotIds: {
      type: [mongoose.Schema.Types.ObjectId],
      ref: 'AvailabilitySlot',
      default: [],
    },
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
