const mongoose = require('mongoose');
const { ROOM_STATUS } = require('../constants/domain');

const roomSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    floor: { type: Number, required: true, min: 1, index: true },
    cabin: { type: String, required: true, trim: true },
    capacity: { type: Number, default: 2, min: 1 },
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
    maintenanceReason: { type: String, default: '', trim: true },
  },
  { timestamps: true }
);

roomSchema.index({ floor: 1, cabin: 1 }, { unique: true });

module.exports = mongoose.model('Room', roomSchema);
