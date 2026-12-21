const mongoose = require('mongoose');
const { SLOT_STATUS } = require('../constants/domain');

const availabilitySlotSchema = new mongoose.Schema(
  {
    interviewerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'InterviewerProfile',
      required: true,
      index: true,
    },
    label: { type: String, required: true, trim: true },
    startTime: { type: String, required: true, trim: true },
    endTime: { type: String, required: true, trim: true },
    status: {
      type: String,
      enum: Object.values(SLOT_STATUS),
      default: SLOT_STATUS.LOCKED_AVAILABLE,
      index: true,
    },
    assignedInterviewId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Interview',
      default: null,
    },
    lockedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

availabilitySlotSchema.index(
  { interviewerId: 1, startTime: 1, endTime: 1 },
  { unique: true }
);

module.exports = mongoose.model('AvailabilitySlot', availabilitySlotSchema);
