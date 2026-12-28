const mongoose = require('mongoose');
const { ROOM_STATUS, ROOM_TYPES } = require('../constants/domain');

const roomSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    floor: { type: Number, required: true, min: 1, index: true },
    wing: { type: String, enum: ['NORTH', 'SOUTH'], default: 'NORTH', index: true },
    cabin: { type: String, required: true, trim: true },
    capacity: { type: Number, default: 2, min: 1 },
    roomType: {
      type: String,
      enum: Object.values(ROOM_TYPES),
      default: ROOM_TYPES.CABIN,
      index: true,
    },
    status: {
      type: String,
      enum: Object.values(ROOM_STATUS),
      default: ROOM_STATUS.AVAILABLE,
      index: true,
    },
    currentInterviewId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Interview',
      default: null,
    },
    createdByInterviewerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'InterviewerProfile',
      default: null,
    },
    panelMembers: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'InterviewerProfile' }],
      default: [],
    },
    pendingInvites: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'InterviewerProfile' }],
      default: [],
    },
    maintenanceReason: { type: String, default: '', trim: true },
  },
  { timestamps: true }
);

roomSchema.index({ floor: 1, wing: 1, cabin: 1 }, { unique: true });

module.exports = mongoose.model('Room', roomSchema);
