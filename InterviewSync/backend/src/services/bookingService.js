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
  ROOM_TYPES,
  ASSIGNMENT_MODES,
  ASSIGNMENT_STATUS,
  SLOT_STATUS,
  VERDICTS,
  DELAY_GRACE_MINUTES,
  getNextRound,
} = require('../constants/domain');
const { ConflictError, NotFoundError, ValidationError } = require('../utils/errors');
const { calculateSkillOverlap } = require('../utils/skills');
const { recomputeQueuePositions } = require('./candidateService');
const {
  getActiveStructure,
  getNextRoundFromStructure,
  getRoundTypeFromStructure,
  isInterviewerEligibleForRound,
} = require('./structureService');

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
  const activeStructure = await getActiveStructure();
  if (!activeStructure) {
    throw new ConflictError(
      'Cannot schedule interviews until an Admin creates and activates an Interview Structure.'
    );
  }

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

      const candidateRoundType = getRoundTypeFromStructure(activeStructure, candidate.currentRound);
      if (!isInterviewerEligibleForRound(interviewer, candidate.currentRound, candidateRoundType)) {
        throw new ConflictError(
          `Round type mismatch: ${candidate.fullName} is in a ${candidateRoundType} round (${candidate.currentRound}), so they can only be assigned to a ${candidateRoundType} interviewer.`
        );
      }

      const slot = await AvailabilitySlot.findOneAndUpdate(
        {
          _id: slotId,
          interviewerId: interviewer._id,
          status: SLOT_STATUS.UNLOCKED,
        },
        { $set: { status: SLOT_STATUS.BOOKED } },
        sessionOpts(session)
      );

      if (!slot) {
        throw new ConflictError('Selected availability slot is already booked or unavailable.');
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
        assignmentMode:
          room.roomType === ROOM_TYPES.CONFERENCE_ROOM
            ? ASSIGNMENT_MODES.PANEL_CONFERENCE
            : ASSIGNMENT_MODES.SOLO,
        assignmentStatus: ASSIGNMENT_STATUS.PENDING_INTERVIEWER_ACCEPTANCE,
        panelMembers: [
          {
            interviewerId: interviewer._id,
            status: ASSIGNMENT_STATUS.PENDING_INTERVIEWER_ACCEPTANCE,
          },
        ],
        floor: room.floor,
        wing: room.wing || '',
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
            $set: { status: SLOT_STATUS.UNLOCKED, assignedInterviewId: null },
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

async function promoteNextQueuedInterview(interviewerId, actor) {
  const nextQueued = await Interview.findOne({
    interviewerId,
    status: INTERVIEW_STATUS.QUEUED,
  }).sort({ roomQueuePosition: 1, createdAt: 1 });

  if (!nextQueued) return null;

  const candidate = await CandidateProfile.findById(nextQueued.candidateId);
  if (!candidate || ![CANDIDATE_STATUS.WAITING, CANDIDATE_STATUS.ON_HOLD, CANDIDATE_STATUS.DELAYED].includes(candidate.status)) {
    await Interview.deleteOne({ _id: nextQueued._id });
    return promoteNextQueuedInterview(interviewerId, actor);
  }

  const room =
    (await Room.findOne({ _id: nextQueued.roomId, status: ROOM_STATUS.AVAILABLE })) ||
    (await Room.findOne({ status: ROOM_STATUS.AVAILABLE }));

  if (!room) return null;

  nextQueued.status = INTERVIEW_STATUS.SCHEDULED;
  nextQueued.assignmentStatus = ASSIGNMENT_STATUS.PENDING_INTERVIEWER_ACCEPTANCE;
  nextQueued.roomQueuePosition = null;
  nextQueued.roomId = room._id;
  nextQueued.floor = room.floor;
  nextQueued.cabin = room.cabin;
  nextQueued.panelMembers = [
    {
      interviewerId,
      status: ASSIGNMENT_STATUS.PENDING_INTERVIEWER_ACCEPTANCE,
    },
  ];
  await nextQueued.save();

  await Promise.all([
    Room.findByIdAndUpdate(room._id, {
      $set: { status: ROOM_STATUS.OCCUPIED, currentInterviewId: nextQueued._id },
    }),
    InterviewerProfile.findByIdAndUpdate(interviewerId, {
      $set: { isCurrentlyFree: false, activeInterviewId: nextQueued._id },
    }),
    CandidateProfile.findByIdAndUpdate(candidate._id, {
      $set: {
        status: CANDIDATE_STATUS.IN_ROUND,
        assignedInterviewId: nextQueued._id,
        assignedRoomId: room._id,
        assignedFloor: room.floor,
        assignedCabin: room.cabin,
      },
    }),
  ]);

  // Re-number remaining queued entries cleanly (1, 2, 3...)
  const remaining = await Interview.find({
    interviewerId,
    status: INTERVIEW_STATUS.QUEUED,
  }).sort({ roomQueuePosition: 1, createdAt: 1 });
  await Promise.all(
    remaining.map((item, idx) =>
      Interview.findByIdAndUpdate(item._id, { $set: { roomQueuePosition: idx + 1 } })
    )
  );

  await recomputeQueuePositions();
  await createLog({
    candidateId: candidate._id,
    interviewId: nextQueued._id,
    round: nextQueued.round,
    eventType: 'AUTO_PROMOTED_FROM_QUEUE',
    summary: `Promoted from queue to pending acceptance for next interview.`,
    actorName: actor.name,
    actorRole: actor.role,
  });

  return nextQueued.toObject();
}

async function submitFeedback(interviewId, feedbackPayload, actor) {
  const result = await runWithOptionalTransaction(async (session) => {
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
        releaseSlotTo: SLOT_STATUS.UNLOCKED,
      },
      session
    );

    // Also release any co-interviewers who joined this panel interview.
    if (Array.isArray(interview.panelMembers) && interview.panelMembers.length > 0) {
      const coIds = interview.panelMembers
        .map((m) => m.interviewerId)
        .filter((id) => id && String(id) !== String(interview.interviewerId));
      if (coIds.length > 0) {
        await InterviewerProfile.updateMany(
          { _id: { $in: coIds } },
          { $set: { isCurrentlyFree: true, activeInterviewId: null } },
          session ? { session } : undefined
        );
      }
    }

    const verdict = feedbackPayload.verdict;
    let nextStatus = CANDIDATE_STATUS.WAITING;
    let nextRound = interview.round;
    let logSummary = '';

    if (verdict === VERDICTS.PASS || verdict === VERDICTS.SELECT) {
      const activeStructure = await getActiveStructure();
      const upcomingRound = activeStructure
        ? getNextRoundFromStructure(activeStructure, interview.round)
        : getNextRound(interview.round);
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

  // Automatically promote the next queued candidate for this interviewer (pending Accept/Reject).
  const promotedNext = await promoteNextQueuedInterview(result.interview.interviewerId, actor);
  return {
    ...result,
    promotedNext,
  };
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
        releaseSlotTo: SLOT_STATUS.UNLOCKED,
      },
      session
    );

    // Also release any co-interviewers who joined this panel interview.
    if (Array.isArray(interview.panelMembers) && interview.panelMembers.length > 0) {
      const coIds = interview.panelMembers
        .map((m) => m.interviewerId)
        .filter((id) => id && String(id) !== String(interview.interviewerId));
      if (coIds.length > 0) {
        await InterviewerProfile.updateMany(
          { _id: { $in: coIds } },
          { $set: { isCurrentlyFree: true, activeInterviewId: null } },
          session ? { session } : undefined
        );
      }
    }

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
        releaseSlotTo: SLOT_STATUS.UNLOCKED,
      },
      session
    );

    // Also release any co-interviewers who joined this panel interview.
    if (Array.isArray(interview.panelMembers) && interview.panelMembers.length > 0) {
      const coIds = interview.panelMembers
        .map((m) => m.interviewerId)
        .filter((id) => id && String(id) !== String(interview.interviewerId));
      if (coIds.length > 0) {
        await InterviewerProfile.updateMany(
          { _id: { $in: coIds } },
          { $set: { isCurrentlyFree: true, activeInterviewId: null } },
          session ? { session } : undefined
        );
      }
    }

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
    .populate('roomId', 'name code floor cabin roomType status')
    .populate('slotId', 'label startTime endTime status')
    .populate('panelMembers.interviewerId', 'fullName email floor cabin')
    .sort({ updatedAt: -1 })
    .lean();
}

async function acceptAssignment(interviewId, actorUser) {
  const interviewer = await InterviewerProfile.findOne({ userId: actorUser._id }).lean();
  if (!interviewer) {
    throw new NotFoundError('Interviewer profile not found');
  }

  const interview = await Interview.findById(interviewId);
  if (!interview || ![INTERVIEW_STATUS.SCHEDULED, INTERVIEW_STATUS.IN_PROGRESS].includes(interview.status)) {
    throw new ConflictError('Interview assignment is no longer active.');
  }

  const isPrimary = String(interview.interviewerId) === String(interviewer._id);
  const member = (interview.panelMembers || []).find(
    (m) => String(m.interviewerId) === String(interviewer._id)
  );
  if (!isPrimary && !member) {
    throw new ConflictError('You are not assigned to this interview.');
  }

  if (member) {
    member.status = ASSIGNMENT_STATUS.ACCEPTED;
    member.respondedAt = new Date();
  } else {
    interview.panelMembers.push({
      interviewerId: interviewer._id,
      status: ASSIGNMENT_STATUS.ACCEPTED,
      respondedAt: new Date(),
    });
  }

  interview.assignmentStatus = ASSIGNMENT_STATUS.ACCEPTED;
  // Auto-start the round immediately when the interviewer accepts.
  if (interview.status === INTERVIEW_STATUS.SCHEDULED) {
    interview.status = INTERVIEW_STATUS.IN_PROGRESS;
    interview.startedAt = interview.startedAt || new Date();
  }
  await interview.save();

  await createLog({
    candidateId: interview.candidateId,
    interviewId: interview._id,
    round: interview.round,
    eventType: 'ASSIGNMENT_ACCEPTED',
    summary: `${interviewer.fullName} accepted the assignment — round started automatically.`,
    actorName: actorUser.name,
    actorRole: actorUser.role,
  });

  return interview.toObject();
}

async function rejectAssignment(interviewId, reason, actorUser) {
  return runWithOptionalTransaction(async (session) => {
    const interviewer = await InterviewerProfile.findOne({ userId: actorUser._id })
      .session(session || null)
      .lean();
    if (!interviewer) {
      throw new NotFoundError('Interviewer profile not found');
    }

    const interview = await Interview.findById(interviewId).session(session || null);
    if (!interview || ![INTERVIEW_STATUS.SCHEDULED, INTERVIEW_STATUS.IN_PROGRESS].includes(interview.status)) {
      throw new ConflictError('Interview assignment is no longer active.');
    }

    const isPrimary = String(interview.interviewerId) === String(interviewer._id);
    const member = (interview.panelMembers || []).find(
      (m) => String(m.interviewerId) === String(interviewer._id)
    );
    if (!isPrimary && !member) {
      throw new ConflictError('You are not assigned to this interview.');
    }

    if (member) {
      member.status = ASSIGNMENT_STATUS.REJECTED;
      member.rejectionReason = reason;
      member.respondedAt = new Date();
    }

    const othersRemaining = (interview.panelMembers || []).some(
      (m) =>
        String(m.interviewerId) !== String(interviewer._id) &&
        m.status !== ASSIGNMENT_STATUS.REJECTED
    );

    if (!othersRemaining) {
      interview.status = INTERVIEW_STATUS.CANCELLED_EMERGENCY;
      interview.assignmentStatus = ASSIGNMENT_STATUS.REJECTED;
      interview.rejectionReason = reason;
      interview.endedAt = new Date();
      interview.cancellationReason = `Rejected by ${interviewer.fullName}: ${reason}`;
      await interview.save(session ? { session } : undefined);

      await releaseResources(
        {
          roomId: interview.roomId,
          interviewerId: interview.interviewerId,
          slotId: interview.slotId,
          releaseSlotTo: SLOT_STATUS.UNLOCKED,
        },
        session
      );

      await CandidateProfile.findByIdAndUpdate(
        interview.candidateId,
        {
          $set: {
            status: CANDIDATE_STATUS.WAITING,
            queueEnteredAt: new Date(),
            assignedInterviewId: null,
            assignedRoomId: null,
            assignedFloor: null,
            assignedCabin: '',
          },
        },
        session ? { session } : undefined
      );
    } else {
      await interview.save(session ? { session } : undefined);
    }

    await createLog(
      {
        candidateId: interview.candidateId,
        interviewId: interview._id,
        round: interview.round,
        eventType: 'ASSIGNMENT_REJECTED',
        summary: `${interviewer.fullName} rejected assignment. Reason: ${reason}`,
        actorName: actorUser.name,
        actorRole: actorUser.role,
      },
      session
    );

    await recomputeQueuePositions(session);
    return interview.toObject();
  });
}

async function addPanelMember(interviewId, interviewerId, actorUser) {
  const interview = await Interview.findById(interviewId);
  if (!interview || ![INTERVIEW_STATUS.SCHEDULED, INTERVIEW_STATUS.IN_PROGRESS].includes(interview.status)) {
    throw new ConflictError('Can only add panel members to an active or scheduled interview.');
  }

  const coInterviewerHasOpenSlot = await AvailabilitySlot.exists({
    interviewerId,
    status: SLOT_STATUS.UNLOCKED,
  });
  if (!coInterviewerHasOpenSlot) {
    throw new ConflictError('Selected interviewer does not have an available slot right now and cannot be added as co-interviewer.');
  }

  const existingConfRoom = await Room.findOne({
    roomType: 'CONFERENCE_ROOM',
    panelMembers: interviewerId,
  })
    .select('name')
    .lean();
  if (existingConfRoom) {
    throw new ConflictError(
      `Selected interviewer is already part of conference room "${existingConfRoom.name}".`
    );
  }

  const coInterviewer = await InterviewerProfile.findOneAndUpdate(
    {
      _id: interviewerId,
      isCurrentlyFree: true,
      emergencyMode: false,
      unavailableForDay: { $ne: true },
    },
    {
      $set: {
        isCurrentlyFree: false,
        activeInterviewId: interview._id,
      },
    },
    { new: true }
  ).lean();

  if (!coInterviewer) {
    throw new ConflictError('Selected interviewer is not currently free or is in emergency mode.');
  }

  const alreadyMember = (interview.panelMembers || []).some(
    (m) => String(m.interviewerId) === String(coInterviewer._id)
  );
  if (alreadyMember || String(interview.interviewerId) === String(coInterviewer._id)) {
    await InterviewerProfile.findByIdAndUpdate(coInterviewer._id, {
      $set: { isCurrentlyFree: true, activeInterviewId: null },
    });
    throw new ConflictError(`${coInterviewer.fullName} is already on this interview panel.`);
  }

  interview.assignmentMode = ASSIGNMENT_MODES.PANEL_CONFERENCE;
  interview.panelMembers.push({
    interviewerId: coInterviewer._id,
    status: ASSIGNMENT_STATUS.PENDING_INTERVIEWER_ACCEPTANCE,
  });
  await interview.save();

  await createLog({
    candidateId: interview.candidateId,
    interviewId: interview._id,
    round: interview.round,
    eventType: 'PANEL_MEMBER_ADDED',
    summary: `Added ${coInterviewer.fullName} as co-interviewer (marked unavailable).`,
    actorName: actorUser.name,
    actorRole: actorUser.role,
  });

  return Interview.findById(interview._id)
    .populate('panelMembers.interviewerId', 'fullName email floor cabin')
    .lean();
}

async function removePanelMember(interviewId, interviewerId, actorUser) {
  const interview = await Interview.findById(interviewId);
  if (!interview || ![INTERVIEW_STATUS.SCHEDULED, INTERVIEW_STATUS.IN_PROGRESS].includes(interview.status)) {
    throw new ConflictError('Interview is not active.');
  }

  if (String(interview.interviewerId) === String(interviewerId)) {
    throw new ValidationError('Cannot remove the primary interviewer from this interview.');
  }

  const beforeLen = (interview.panelMembers || []).length;
  interview.panelMembers = (interview.panelMembers || []).filter(
    (m) => String(m.interviewerId) !== String(interviewerId)
  );

  if (interview.panelMembers.length === beforeLen) {
    throw new NotFoundError('Co-interviewer is not part of this panel.');
  }

  const hasCoInterviewers = interview.panelMembers.some(
    (m) => String(m.interviewerId) !== String(interview.interviewerId)
  );
  if (!hasCoInterviewers) {
    interview.assignmentMode = ASSIGNMENT_MODES.SOLO;
  }

  await interview.save();

  const freed = await InterviewerProfile.findByIdAndUpdate(
    interviewerId,
    { $set: { isCurrentlyFree: true, activeInterviewId: null } },
    { new: true }
  ).lean();

  await createLog({
    candidateId: interview.candidateId,
    interviewId: interview._id,
    round: interview.round,
    eventType: 'PANEL_MEMBER_REMOVED',
    summary: `Removed ${freed?.fullName || 'co-interviewer'} from panel (now available).`,
    actorName: actorUser.name,
    actorRole: actorUser.role,
  });

  return Interview.findById(interview._id)
    .populate('panelMembers.interviewerId', 'fullName email floor cabin')
    .lean();
}

async function queueCandidateForInterviewer({ candidateId, interviewerId, approvedBy }) {
  const activeStructure = await getActiveStructure();
  if (!activeStructure) {
    throw new ConflictError(
      'Cannot queue candidates until an Admin activates an Interview Structure.'
    );
  }

  const [candidate, interviewer] = await Promise.all([
    CandidateProfile.findById(candidateId),
    InterviewerProfile.findById(interviewerId).populate('defaultRoomId'),
  ]);

  if (!candidate) throw new NotFoundError('Candidate not found');
  if (!interviewer) throw new NotFoundError('Interviewer not found');

  if (![CANDIDATE_STATUS.WAITING, CANDIDATE_STATUS.ON_HOLD, CANDIDATE_STATUS.DELAYED].includes(candidate.status)) {
    throw new ConflictError(`Cannot queue candidate with status "${candidate.status}".`);
  }

  const candidateRoundType = getRoundTypeFromStructure(activeStructure, candidate.currentRound);
  if (!isInterviewerEligibleForRound(interviewer, candidate.currentRound, candidateRoundType)) {
    throw new ConflictError(
      `Round type mismatch: ${candidate.fullName} is in a ${candidateRoundType} round (${candidate.currentRound}), so they can only be queued for a ${candidateRoundType} interviewer.`
    );
  }

  const existingQueued = await Interview.findOne({
    candidateId: candidate._id,
    interviewerId: interviewer._id,
    status: INTERVIEW_STATUS.QUEUED,
  }).lean();
  if (existingQueued) {
    throw new ConflictError(`${candidate.fullName} is already queued for ${interviewer.fullName}.`);
  }

  const queuedCount = await Interview.countDocuments({
    interviewerId: interviewer._id,
    status: INTERVIEW_STATUS.QUEUED,
  });

  const room =
    interviewer.defaultRoomId ||
    (await Room.findOne({ status: { $ne: ROOM_STATUS.MAINTENANCE } }).lean());
  if (!room) {
    throw new ConflictError('No room available to attach to this queued assignment.');
  }

  const overlap = calculateSkillOverlap(
    candidate.primaryTechStack,
    interviewer.preferredStacks,
    candidate.secondaryTechStack
  );

  const queuedInterview = await Interview.create({
    candidateId: candidate._id,
    interviewerId: interviewer._id,
    slotId: null,
    roomId: room._id,
    round: candidate.currentRound,
    status: INTERVIEW_STATUS.QUEUED,
    assignmentMode: ASSIGNMENT_MODES.SOLO,
    assignmentStatus: ASSIGNMENT_STATUS.QUEUED,
    roomQueuePosition: queuedCount + 1,
    floor: room.floor,
    wing: room.wing || '',
    cabin: room.cabin,
    matchScore: overlap.matchPercentage,
    matchingSkills: overlap.matchingSkills,
    requiredSkills: candidate.primaryTechStack,
    scheduledAt: new Date(),
    approvedBy: approvedBy._id,
  });

  await createLog({
    candidateId: candidate._id,
    interviewId: queuedInterview._id,
    round: candidate.currentRound,
    eventType: 'QUEUED_FOR_INTERVIEWER',
    summary: `Queued at position #${queuedCount + 1} for ${interviewer.fullName} (${overlap.matchPercentage}% skill match).`,
    actorName: approvedBy.name,
    actorRole: approvedBy.role,
  });

  return Interview.findById(queuedInterview._id)
    .populate('candidateId', 'fullName email currentRound status')
    .populate('interviewerId', 'fullName floor cabin')
    .lean();
}

async function unqueueCandidateFromInterviewer(interviewId, actor) {
  const queued = await Interview.findOne({
    _id: interviewId,
    status: INTERVIEW_STATUS.QUEUED,
  });

  if (!queued) {
    throw new NotFoundError('Queued assignment not found or already started.');
  }

  const { candidateId, interviewerId, round } = queued;
  await Interview.deleteOne({ _id: queued._id });

  // Re-number remaining queued entries for this interviewer cleanly (1, 2, 3...)
  const remaining = await Interview.find({
    interviewerId,
    status: INTERVIEW_STATUS.QUEUED,
  }).sort({ roomQueuePosition: 1, createdAt: 1 });

  await Promise.all(
    remaining.map((item, idx) =>
      Interview.findByIdAndUpdate(item._id, { $set: { roomQueuePosition: idx + 1 } })
    )
  );

  await createLog({
    candidateId,
    round,
    eventType: 'UNQUEUED_FROM_INTERVIEWER',
    summary: `Removed from interviewer queue by ${actor.name}.`,
    actorName: actor.name,
    actorRole: actor.role,
  });

  return { removedInterviewId: interviewId, remainingCount: remaining.length };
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
  acceptAssignment,
  rejectAssignment,
  addPanelMember,
  removePanelMember,
  queueCandidateForInterviewer,
  unqueueCandidateFromInterviewer,
};
