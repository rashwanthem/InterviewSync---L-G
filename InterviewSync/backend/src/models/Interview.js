const mongoose = require('mongoose');
const {
  ROUNDS,
  INTERVIEW_STATUS,
  ASSIGNMENT_MODES,
  ASSIGNMENT_STATUS,
  VERDICTS,
} = require('../constants/domain');

const panelMemberSchema = new mongoose.Schema(
  {
    interviewerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'InterviewerProfile',
      required: true,
    },
    status: {
      type: String,
      enum: [
        ASSIGNMENT_STATUS.PENDING_INTERVIEWER_ACCEPTANCE,
        ASSIGNMENT_STATUS.ACCEPTED,
        ASSIGNMENT_STATUS.REJECTED,
      ],
      default: ASSIGNMENT_STATUS.PENDING_INTERVIEWER_ACCEPTANCE,
    },
    rejectionReason: { type: String, default: '', trim: true },
    respondedAt: { type: Date, default: null },
  },
  { _id: false }
);

const feedbackSchema = new mongoose.Schema(
  {
    verdict: { type: String, enum: Object.values(VERDICTS), required: true },
    technicalScore: { type: Number, min: 1, max: 5, required: true },
    communicationScore: { type: Number, min: 1, max: 5, required: true },
    problemSolvingScore: { type: Number, min: 1, max: 5, required: true },
    strengths: { type: String, default: '', trim: true },
    concerns: { type: String, default: '', trim: true },
    comments: { type: String, required: true, trim: true },
    submittedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const interviewSchema = new mongoose.Schema(
  {
    candidateId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'CandidateProfile',
      required: true,
      index: true,
    },
    interviewerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'InterviewerProfile',
      required: true,
      index: true,
    },
    slotId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AvailabilitySlot',
      default: null,
    },
    roomId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Room',
      required: true,
      index: true,
    },
    round: {
      type: String,
      enum: Object.values(ROUNDS),
      required: true,
      index: true,
    },
    status: {
      type: String,
      enum: Object.values(INTERVIEW_STATUS),
      default: INTERVIEW_STATUS.SCHEDULED,
      index: true,
    },
    assignmentMode: {
      type: String,
      enum: Object.values(ASSIGNMENT_MODES),
      default: ASSIGNMENT_MODES.SOLO,
    },
    assignmentStatus: {
      type: String,
      enum: Object.values(ASSIGNMENT_STATUS),
      default: ASSIGNMENT_STATUS.PENDING_INTERVIEWER_ACCEPTANCE,
      index: true,
    },
    panelMembers: { type: [panelMemberSchema], default: [] },
    roomQueuePosition: { type: Number, default: null },
    rejectionReason: { type: String, default: '', trim: true },
    floor: { type: Number, required: true },
    wing: { type: String, enum: ['NORTH', 'SOUTH', ''], default: '' },
    cabin: { type: String, required: true },
    matchScore: { type: Number, default: 0, min: 0, max: 100 },
    matchingSkills: { type: [String], default: [] },
    requiredSkills: { type: [String], default: [] },
    scheduledAt: { type: Date, default: Date.now },
    startedAt: { type: Date, default: null },
    endedAt: { type: Date, default: null },
    delayGraceUntil: { type: Date, default: null },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    feedback: { type: feedbackSchema, default: null },
    cancellationReason: { type: String, default: '' },
  },
  { timestamps: true }
);

// Partial unique indexes guarantee no two active interviews can occupy the same room,
// interviewer, or slot simultaneously at the database layer.
const activeStatuses = [INTERVIEW_STATUS.SCHEDULED, INTERVIEW_STATUS.IN_PROGRESS];

interviewSchema.index(
  { roomId: 1 },
  { unique: true, partialFilterExpression: { status: { $in: activeStatuses } }, name: 'uniq_active_room' }
);
interviewSchema.index(
  { interviewerId: 1 },
  {
    unique: true,
    partialFilterExpression: { status: { $in: activeStatuses } },
    name: 'uniq_active_interviewer',
  }
);
interviewSchema.index(
  { slotId: 1 },
  { unique: true, partialFilterExpression: { status: { $in: activeStatuses } }, name: 'uniq_active_slot' }
);
interviewSchema.index(
  { candidateId: 1 },
  {
    unique: true,
    partialFilterExpression: { status: { $in: activeStatuses } },
    name: 'uniq_active_candidate',
  }
);

module.exports = mongoose.model('Interview', interviewSchema);
