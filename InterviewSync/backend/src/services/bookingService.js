const { runWithOptionalTransaction, hasTransactionSupport } = require('../config/db');
const CandidateProfile = require('../models/CandidateProfile');
const InterviewerProfile = require('../models/InterviewerProfile');
const AvailabilitySlot = require('../models/AvailabilitySlot');
const Room = require('../models/Room');
const Interview = require('../models/Interview');
const RoundLog = require('../models/RoundLog');
const {
  CANDIDATE_STATUS,
  INTERVIEW_STATUS,
  ROOM_STATUS,
  SLOT_STATUS,
  VERDICTS,
  DELAY_GRACE_MINUTES,
  getNextRound,
} = require('../constants/domain');
const { ConflictError, NotFoundError, ValidationError } = require('../utils/errors');
const { calculateSkillOverlap } = require('../utils/skills');
const { recomputeQueuePositions } = require('./candidateService');

function sessionOpts(session) {
  return session ? { session, new: true } : { new: true };
}

async function createLog(entry, session = null) {
  if (session) {
    await RoundLog.create([entry], { session });
  } else {
    await RoundLog.create(entry);
  }
}

async function releaseResources({ roomId, interviewerId, slotId, releaseSlotTo = SLOT_STATUS.LOCKED_AVAILABLE }, session = null) {
  const opts = session ? { session } : undefined;
  const tasks = [];

  if (roomId) {
    tasks.push(
      Room.findOneAndUpdate(
        { _id: roomId, status: ROOM_STATUS.OCCUPIED },
        { $set: { status: ROOM_STATUS.AVAILABLE, currentInterviewId: null } },
        opts
      )
    );
  }

  if (interviewerId) {
    tasks.push(
      InterviewerProfile.findByIdAndUpdate(
        interviewerId,
        { $set: { isCurrentlyFree: true, activeInterviewId: null } },
        opts
      )
    );
  }

  if (slotId) {
    tasks.push(
      AvailabilitySlot.findOneAndUpdate(
        { _id: slotId, status: SLOT_STATUS.BOOKED },
        { $set: { status: releaseSlotTo, assignedInterviewId: null } },
        opts
      )
    );
  }

  await Promise.all(tasks);
}

/**
 * Concurrency-safe match approval:
 * Locks candidate, interviewer, availability slot, and room using atomic conditional
 * findOneAndUpdate guards (plus MongoDB transactions when on a replica set and
 * compensating rollback when running on standalone MongoDB).
 */
async function approveMatch({ candidateId, interviewerId, slotId, roomId, approvedBy }) {
  return runWithOptionalTransaction(async (session) => {
    const acquired = {
      candidate: false,
      interviewer: false,
      slot: false,
      room: false,
    };

    try {
      const candidate = await CandidateProfile.findOneAndUpdate(
        {
          _id: candidateId,
          status: { $in: [CANDIDATE_STATUS.WAITING, CANDIDATE_STATUS.DELAYED, CANDIDATE_STATUS.ON_HOLD] },
        },
        {
          $set: {
            status: CANDIDATE_STATUS.IN_ROUND,
            delayGraceUntil: null,
          },
        },
        sessionOpts(session)
      );

      if (!candidate) {
        throw new ConflictError('Candidate is no longer available in the waiting queue.');
      }
      acquired.candidate = true;

      const interviewer = await InterviewerProfile.findOneAndUpdate(
        {
          _id: interviewerId,
          isCurrentlyFree: true,
          emergencyMode: false,
          eligibleRounds: candidate.currentRound,
        },
        { $set: { isCurrentlyFree: false } },
        sessionOpts(session)
      );

      if (!interviewer) {
        throw new ConflictError(
          'Interviewer is busy, in emergency mode, or not eligible for this round.'
        );
      }
      acquired.interviewer = true;

      const slot = await AvailabilitySlot.findOneAndUpdate(
        {
          _id: slotId,
          interviewerId: interviewer._id,
          status: SLOT_STATUS.LOCKED_AVAILABLE,
        },
        { $set: { status: SLOT_STATUS.BOOKED } },
        sessionOpts(session)
      );

      if (!slot) {
        throw new ConflictError('Selected availability slot was already booked or unlocked.');
      }
      acquired.slot = true;

      const room = await Room.findOneAndUpdate(
        {
          _id: roomId,
          status: ROOM_STATUS.AVAILABLE,
        },
        { $set: { status: ROOM_STATUS.OCCUPIED } },
        sessionOpts(session)
      );

      if (!room) {
        throw new ConflictError('Selected room is occupied or currently in maintenance.');
      }
      acquired.room = true;

      const overlap = calculateSkillOverlap(
        candidate.primaryTechStack,
        interviewer.preferredStacks,
        candidate.secondaryTechStack
      );

      const interviewPayload = {
        candidateId: candidate._id,
        interviewerId: interviewer._id,
        slotId: slot._id,
        roomId: room._id,
        round: candidate.currentRound,
        status: INTERVIEW_STATUS.SCHEDULED,
        floor: room.floor,
        cabin: room.cabin,
        matchScore: overlap.matchPercentage,
        matchingSkills: overlap.matchingSkills,
        requiredSkills: candidate.primaryTechStack,
        scheduledAt: new Date(),
        approvedBy: approvedBy._id,
      };

      let interview;
      if (session) {
        [interview] = await Interview.create([interviewPayload], { session });
      } else {
        interview = await Interview.create(interviewPayload);
      }

      const opts = session ? { session } : undefined;
      await Promise.all([
        CandidateProfile.findByIdAndUpdate(
          candidate._id,
          {
            $set: {
              assignedInterviewId: interview._id,
              assignedRoomId: room._id,
              assignedFloor: room.floor,
              assignedCabin: room.cabin,
            },
          },
          opts
        ),
        InterviewerProfile.findByIdAndUpdate(
          interviewer._id,
          { $set: { activeInterviewId: interview._id } },
          opts
        ),
        AvailabilitySlot.findByIdAndUpdate(
          slot._id,
          { $set: { assignedInterviewId: interview._id } },
          opts
        ),
        Room.findByIdAndUpdate(
          room._id,
          { $set: { currentInterviewId: interview._id } },
          opts
        ),
      ]);

      await createLog(
        {
          candidateId: candidate._id,
          interviewId: interview._id,
          round: candidate.currentRound,
          eventType: 'MATCH_APPROVED',
          summary: `Assigned to ${interviewer.fullName} in Floor ${room.floor}, Cabin ${room.cabin} (${overlap.matchPercentage}% stack match).`,
          actorName: approvedBy.name,
          actorRole: approvedBy.role,
          metadata: {
            matchScore: overlap.matchPercentage,
            matchingSkills: overlap.matchingSkills,
            roomCode: room.code,
          },
        },
        session
      );

      await recomputeQueuePositions(session);

      return Interview.findById(interview._id)
        .populate('candidateId', 'fullName email currentRound status primaryTechStack links')
        .populate('interviewerId', 'fullName email floor cabin')
        .populate('roomId', 'name code floor cabin status')
        .populate('slotId', 'label startTime endTime status')
        .session(session || null)
        .lean();
    } catch (error) {
      // Compensating rollback for standalone MongoDB when a later lock guard fails.
      if (!hasTransactionSupport()) {
        if (acquired.room) {
          await Room.findByIdAndUpdate(roomId, {
            $set: { status: ROOM_STATUS.AVAILABLE, currentInterviewId: null },
          });
        }
        if (acquired.slot) {
          await AvailabilitySlot.findByIdAndUpdate(slotId, {
            $set: { status: SLOT_STATUS.LOCKED_AVAILABLE, assignedInterviewId: null },
          });
        }
        if (acquired.interviewer) {
          await InterviewerProfile.findByIdAndUpdate(interviewerId, {
            $set: { isCurrentlyFree: true, activeInterviewId: null },
          });
        }
        if (acquired.candidate) {
          await CandidateProfile.findByIdAndUpdate(candidateId, {
            $set: { status: CANDIDATE_STATUS.WAITING },
          });
        }
      }
      throw error;
    }
  });
}

async function startInterviewRound(interviewId, actor) {
  const interview = await Interview.findOneAndUpdate(
    { _id: interviewId, status: INTERVIEW_STATUS.SCHEDULED },
    { $set: { status: INTERVIEW_STATUS.IN_PROGRESS, startedAt: new Date() } },
    { new: true }
  );

  if (!interview) {
    throw new ConflictError('Interview cannot be started from its current status.');
  }

  await createLog({
    candidateId: interview.candidateId,
    interviewId: interview._id,
    round: interview.round,
    eventType: 'ROUND_STARTED',
    summary: `${interview.round} started in Floor ${interview.floor}, Cabin ${interview.cabin}.`,
    actorName: actor.name,
    actorRole: actor.role,
  });

  return interview.toObject();
}

async function submitFeedback(interviewId, feedbackPayload, actor) {
  return runWithOptionalTransaction(async (session) => {
    const opts = session ? { session, new: true } : { new: true };
    const interview = await Interview.findOneAndUpdate(
      {
        _id: interviewId,
        status: { $in: [INTERVIEW_STATUS.SCHEDULED, INTERVIEW_STATUS.IN_PROGRESS] },
      },
      {
        $set: {
          status: INTERVIEW_STATUS.COMPLETED,
          endedAt: new Date(),
          feedback: {
            ...feedbackPayload,
            submittedAt: new Date(),
          },
        },
      },
      opts
    );

    if (!interview) {
      throw new ConflictError('Feedback already submitted or interview is not active.');
    }

    await releaseResources(
      {
        roomId: interview.roomId,
        interviewerId: interview.interviewerId,
        slotId: interview.slotId,
      },
      session
    );

    const verdict = feedbackPayload.verdict;
    let nextStatus = CANDIDATE_STATUS.WAITING;
    let nextRound = interview.round;
    let logSummary = '';

    if (verdict === VERDICTS.PASS || verdict === VERDICTS.SELECT) {
      const upcomingRound = getNextRound(interview.round);
      if (upcomingRound) {
        nextRound = upcomingRound;
        nextStatus = CANDIDATE_STATUS.WAITING;
        logSummary = `Passed ${interview.round} (${verdict}). Auto-queued for ${upcomingRound}.`;
      } else {
        nextStatus = CANDIDATE_STATUS.SELECTED;
        logSummary = `Cleared ${interview.round} (${verdict}). Marked as SELECTED.`;
      }
    } else if (verdict === VERDICTS.HOLD) {
      nextStatus = CANDIDATE_STATUS.ON_HOLD;
      logSummary = `Placed ON_HOLD after ${interview.round} pending panel review.`;
    } else {
      nextStatus = CANDIDATE_STATUS.REJECTED;
      logSummary = `Marked REJECTED after ${interview.round}.`;
    }

    const updateFields = {
      status: nextStatus,
      currentRound: nextRound,
      assignedInterviewId: null,
      assignedRoomId: null,
      assignedFloor: null,
      assignedCabin: '',
      delayGraceUntil: null,
    };
    if (nextStatus === CANDIDATE_STATUS.WAITING) {
      updateFields.queueEnteredAt = new Date();
    }

    await CandidateProfile.findByIdAndUpdate(
      interview.candidateId,
      { $set: updateFields },
      session ? { session } : undefined
    );

    await createLog(
      {
        candidateId: interview.candidateId,
        interviewId: interview._id,
        round: interview.round,
        eventType: 'FEEDBACK_SUBMITTED',
        summary: logSummary,
        verdict,
        actorName: actor.name,
        actorRole: actor.role,
        metadata: {
          technicalScore: feedbackPayload.technicalScore,
          communicationScore: feedbackPayload.communicationScore,
          problemSolvingScore: feedbackPayload.problemSolvingScore,
          comments: feedbackPayload.comments,
        },
      },
      session
    );

    await recomputeQueuePositions(session);

    return {
      interview: interview.toObject(),
      nextRound,
      nextStatus,
    };
  });
}

async function markNoShow(interviewId, reason, actor) {
  return runWithOptionalTransaction(async (session) => {
    const interview = await Interview.findOneAndUpdate(
      {
        _id: interviewId,
        status: { $in: [INTERVIEW_STATUS.SCHEDULED, INTERVIEW_STATUS.IN_PROGRESS] },
      },
      {
        $set: {
          status: INTERVIEW_STATUS.NO_SHOW,
          endedAt: new Date(),
          cancellationReason: reason || 'Candidate did not report to assigned cabin',
        },
      },
      sessionOpts(session)
    );

    if (!interview) {
      throw new ConflictError('Interview is not active and cannot be marked NO_SHOW.');
    }

    await releaseResources(
      {
        roomId: interview.roomId,
        interviewerId: interview.interviewerId,
        slotId: interview.slotId,
      },
      session
    );

    await CandidateProfile.findByIdAndUpdate(
      interview.candidateId,
      {
        $set: {
          status: CANDIDATE_STATUS.NO_SHOW,
          assignedInterviewId: null,
          assignedRoomId: null,
          assignedFloor: null,
          assignedCabin: '',
          delayGraceUntil: null,
        },
      },
      session ? { session } : undefined
    );

    await createLog(
      {
        candidateId: interview.candidateId,
        interviewId: interview._id,
        round: interview.round,
        eventType: 'MARKED_NO_SHOW',
        summary: `Candidate marked NO_SHOW. Room and interviewer slot released immediately.`,
        actorName: actor.name,
        actorRole: actor.role,
        metadata: { reason: reason || '' },
      },
      session
    );

    await recomputeQueuePositions(session);
    return interview.toObject();
  });
}

async function markDelayed(interviewId, reason, actor) {
  return runWithOptionalTransaction(async (session) => {
    const graceUntil = new Date(Date.now() + DELAY_GRACE_MINUTES * 60 * 1000);
    const interview = await Interview.findOneAndUpdate(
      {
        _id: interviewId,
        status: { $in: [INTERVIEW_STATUS.SCHEDULED, INTERVIEW_STATUS.IN_PROGRESS] },
      },
      {
        $set: {
          status: INTERVIEW_STATUS.DELAYED,
          endedAt: new Date(),
          delayGraceUntil: graceUntil,
          cancellationReason: reason || `Delayed with ${DELAY_GRACE_MINUTES}-minute grace period`,
        },
      },
      sessionOpts(session)
    );

    if (!interview) {
      throw new ConflictError('Interview is not active and cannot be marked DELAYED.');
    }

    await releaseResources(
      {
        roomId: interview.roomId,
        interviewerId: interview.interviewerId,
        slotId: interview.slotId,
      },
      session
    );

    await CandidateProfile.findByIdAndUpdate(
      interview.candidateId,
      {
        $set: {
          status: CANDIDATE_STATUS.DELAYED,
          assignedInterviewId: null,
          assignedRoomId: null,
          assignedFloor: null,
          assignedCabin: '',
          delayGraceUntil: graceUntil,
        },
      },
      session ? { session } : undefined
    );

    await createLog(
      {
        candidateId: interview.candidateId,
        interviewId: interview._id,
        round: interview.round,
        eventType: 'MARKED_DELAYED',
        summary: `Marked DELAYED (${DELAY_GRACE_MINUTES}-min grace window until ${graceUntil.toLocaleTimeString()}). Room and interviewer slot released.`,
        actorName: actor.name,
        actorRole: actor.role,
        metadata: { reason: reason || '', delayGraceUntil: graceUntil },
      },
      session
    );

    await recomputeQueuePositions(session);
    return {
      interview: interview.toObject(),
      delayGraceUntil: graceUntil,
    };
  });
}

async function moveCandidateToOnHold(candidateId, reason, actor) {
  return runWithOptionalTransaction(async (session) => {
    const candidate = await CandidateProfile.findById(candidateId).session(session || null);
    if (!candidate) {
      throw new NotFoundError('Candidate not found');
    }

    if (candidate.assignedInterviewId) {
      const activeInterview = await Interview.findOneAndUpdate(
        {
          _id: candidate.assignedInterviewId,
          status: { $in: [INTERVIEW_STATUS.SCHEDULED, INTERVIEW_STATUS.IN_PROGRESS] },
        },
        {
          $set: {
            status: INTERVIEW_STATUS.ON_HOLD,
            endedAt: new Date(),
            cancellationReason: reason || 'Moved to panel review hold',
          },
        },
        sessionOpts(session)
      );

      if (activeInterview) {
        await releaseResources(
          {
            roomId: activeInterview.roomId,
            interviewerId: activeInterview.interviewerId,
            slotId: activeInterview.slotId,
          },
          session
        );
      }
    }

    candidate.status = CANDIDATE_STATUS.ON_HOLD;
    candidate.assignedInterviewId = null;
    candidate.assignedRoomId = null;
    candidate.assignedFloor = null;
    candidate.assignedCabin = '';
    candidate.delayGraceUntil = null;
    await candidate.save(session ? { session } : undefined);

    await createLog(
      {
        candidateId: candidate._id,
        round: candidate.currentRound,
        eventType: 'MOVED_ON_HOLD',
        summary: `Moved to ON_HOLD for panel review without locking a room or interviewer. ${reason ? `Reason: ${reason}` : ''}`.trim(),
        actorName: actor.name,
        actorRole: actor.role,
      },
      session
    );

    await recomputeQueuePositions(session);
    return candidate.toObject();
  });
}

async function requeueCandidate(candidateId, actor) {
  const candidate = await CandidateProfile.findById(candidateId);
  if (!candidate) {
    throw new NotFoundError('Candidate not found');
  }

  const allowedFrom = [
    CANDIDATE_STATUS.DELAYED,
    CANDIDATE_STATUS.ON_HOLD,
    CANDIDATE_STATUS.NO_SHOW,
    CANDIDATE_STATUS.PASSED_ROUND,
  ];
  if (!allowedFrom.includes(candidate.status)) {
    throw new ValidationError(
      `Cannot re-queue candidate from status "${candidate.status}".`
    );
  }

  candidate.status = CANDIDATE_STATUS.WAITING;
  candidate.queueEnteredAt = new Date();
  candidate.delayGraceUntil = null;
  candidate.assignedInterviewId = null;
  candidate.assignedRoomId = null;
  candidate.assignedFloor = null;
  candidate.assignedCabin = '';
  await candidate.save();

  await createLog({
    candidateId: candidate._id,
    round: candidate.currentRound,
    eventType: 'REQUEUED',
    summary: `Re-queued for ${candidate.currentRound}.`,
    actorName: actor.name,
    actorRole: actor.role,
  });

  await recomputeQueuePositions();
  return CandidateProfile.findById(candidate._id).lean();
}

async function listInterviews(filters = {}) {
  const query = {};
  if (filters.status) {
    query.status = { $in: String(filters.status).split(',') };
  }
  return Interview.find(query)
    .populate('candidateId', 'fullName email phone primaryTechStack secondaryTechStack links currentRound status isDuplicateFlag')
    .populate('interviewerId', 'fullName email floor cabin preferredStacks')
    .populate('roomId', 'name code floor cabin status')
    .populate('slotId', 'label startTime endTime status')
    .sort({ updatedAt: -1 })
    .lean();
}

module.exports = {
  approveMatch,
  startInterviewRound,
  submitFeedback,
  markNoShow,
  markDelayed,
  moveCandidateToOnHold,
  requeueCandidate,
  listInterviews,
  releaseResources,
};
