const InterviewerProfile = require('../models/InterviewerProfile');
const AvailabilitySlot = require('../models/AvailabilitySlot');
const Interview = require('../models/Interview');
const CandidateProfile = require('../models/CandidateProfile');
const Room = require('../models/Room');
const RoundLog = require('../models/RoundLog');
const User = require('../models/User');
const {
  SLOT_STATUS,
  INTERVIEW_STATUS,
  CANDIDATE_STATUS,
  ROOM_STATUS,
  USER_STATUS,
} = require('../constants/domain');
const { ConflictError, NotFoundError } = require('../utils/errors');
const { normalizeSkillList } = require('../utils/skills');
const { recomputeQueuePositions } = require('./candidateService');
const { getSmartRecommendations } = require('./matchingService');

async function getInterviewerDashboard(userId) {
  const profile = await InterviewerProfile.findOne({ userId })
    .populate('defaultRoomId', 'name code floor cabin status')
    .lean();

  if (!profile) {
    throw new NotFoundError('Interviewer profile not found');
  }

  const [slots, activeInterviews, myQueuedInterviews, completedInterviews] =
    await Promise.all([
      AvailabilitySlot.find({ interviewerId: profile._id })
        .sort({ startTime: 1 })
        .lean(),
      Interview.find({
        $or: [
          { interviewerId: profile._id },
          { 'panelMembers.interviewerId': profile._id },
        ],
        status: { $in: [INTERVIEW_STATUS.SCHEDULED, INTERVIEW_STATUS.IN_PROGRESS] },
      })
        .populate(
          'candidateId',
          'fullName email phone primaryTechStack secondaryTechStack experienceYears links currentRound status notes'
        )
        .populate('roomId', 'name code floor cabin roomType status')
        .populate('slotId', 'label startTime endTime status')
        .populate('panelMembers.interviewerId', 'fullName email floor cabin')
        .sort({ scheduledAt: 1 })
        .lean(),
      Interview.find({
        interviewerId: profile._id,
        status: INTERVIEW_STATUS.QUEUED,
      })
        .populate('candidateId', 'fullName email primaryTechStack currentRound status')
        .sort({ roomQueuePosition: 1, createdAt: 1 })
        .lean(),
      Interview.find({
        interviewerId: profile._id,
        status: { $in: [INTERVIEW_STATUS.COMPLETED, INTERVIEW_STATUS.NO_SHOW, INTERVIEW_STATUS.DELAYED, INTERVIEW_STATUS.CANCELLED_EMERGENCY] },
      })
        .populate('candidateId', 'fullName email primaryTechStack currentRound status')
        .populate('roomId', 'name code floor cabin')
        .sort({ endedAt: -1 })
        .limit(15)
        .lean(),
    ]);

  return {
    profile,
    slots,
    activeInterviews,
    myQueuedInterviews,
    completedInterviews,
  };
}

async function listInterviewers() {
  const [interviewers, slots] = await Promise.all([
    InterviewerProfile.find()
      .populate('defaultRoomId', 'name code floor cabin status')
      .sort({ floor: 1, cabin: 1 })
      .lean(),
    AvailabilitySlot.find().sort({ startTime: 1 }).lean(),
  ]);

  const slotsByInterviewer = new Map();
  for (const slot of slots) {
    const key = slot.interviewerId.toString();
    if (!slotsByInterviewer.has(key)) slotsByInterviewer.set(key, []);
    slotsByInterviewer.get(key).push(slot);
  }

  return interviewers.map((interviewer) => ({
    ...interviewer,
    slots: slotsByInterviewer.get(interviewer._id.toString()) || [],
  }));
}

async function updateInterviewerProfile(userId, payload) {
  const profile = await InterviewerProfile.findOne({ userId });
  if (!profile) {
    throw new NotFoundError('Interviewer profile not found');
  }

  if (payload.fullName !== undefined) profile.fullName = payload.fullName;
  if (payload.floor !== undefined) profile.floor = payload.floor;
  if (payload.wing !== undefined) profile.wing = payload.wing;
  if (payload.cabin !== undefined) profile.cabin = payload.cabin;
  if (payload.preferredStacks !== undefined) {
    profile.preferredStacks = normalizeSkillList(payload.preferredStacks);
  }
  if (payload.eligibleRounds !== undefined) {
    profile.eligibleRounds = payload.eligibleRounds;
  }
  if (payload.defaultRoomId !== undefined) {
    profile.defaultRoomId = payload.defaultRoomId || null;
  }

  // Ensure every interviewer's saved floor + wing + cabin exists as a bookable Room record.
  if (
    !profile.defaultRoomId &&
    profile.floor !== null &&
    profile.floor !== undefined &&
    profile.cabin &&
    String(profile.cabin).trim().length > 0
  ) {
    const wing = profile.wing || 'NORTH';
    const cabin = String(profile.cabin).trim();
    let room = await Room.findOne({ floor: profile.floor, wing, cabin });
    if (!room) {
      const code = `F${profile.floor}-${wing[0]}-${cabin.replace(/[^a-zA-Z0-9]/g, '').toUpperCase()}`;
      const existingByCode = await Room.findOne({ code });
      room =
        existingByCode ||
        (await Room.create({
          name: `Cabin ${cabin}`,
          code,
          floor: profile.floor,
          wing,
          cabin,
          capacity: 2,
          roomType: 'CABIN',
          status: ROOM_STATUS.AVAILABLE,
          createdByInterviewerId: profile._id,
          panelMembers: [profile._id],
        }));
    }
    profile.defaultRoomId = room._id;
  }

  await profile.save();
  await tryActivateOnboardedInterviewer(userId);
  return profile.toObject();
}

async function tryActivateOnboardedInterviewer(userId) {
  const user = await User.findById(userId);
  if (!user || !user.onboardingPending || user.mustChangePassword) {
    return;
  }
  const profile = await InterviewerProfile.findOne({ userId })
    .select('floor wing cabin eligibleRounds unavailableForDay activeInterviewId')
    .lean();
  if (!profile) return;

  const hasLocation =
    profile.floor !== null &&
    profile.floor !== undefined &&
    Boolean(profile.wing) &&
    String(profile.cabin || '').trim().length > 0;
  const hasRounds = Array.isArray(profile.eligibleRounds) && profile.eligibleRounds.length > 0;
  const hasUnlocked = await AvailabilitySlot.exists({
    interviewerId: profile._id,
    status: SLOT_STATUS.UNLOCKED,
  });

  if (hasLocation && hasRounds && (hasUnlocked || profile.unavailableForDay)) {
    user.onboardingPending = false;
    user.status = USER_STATUS.ACTIVE;
    user.isActive = true;
    await user.save();

    if (!profile.unavailableForDay && !profile.activeInterviewId) {
      await InterviewerProfile.findByIdAndUpdate(profile._id, {
        $set: { isCurrentlyFree: true },
      });
    }
  }
}

async function setUnavailableForDay(userId, unavailable, reason = '') {
  const profile = await InterviewerProfile.findOne({ userId });
  if (!profile) {
    throw new NotFoundError('Interviewer profile not found');
  }

  profile.unavailableForDay = Boolean(unavailable);
  profile.unavailableForDayReason = unavailable
    ? reason || 'Not available for the whole day'
    : '';

  if (unavailable) {
    profile.isCurrentlyFree = false;
    const unlockedSlots = await AvailabilitySlot.find({
      interviewerId: profile._id,
      status: SLOT_STATUS.UNLOCKED,
    })
      .select('_id')
      .lean();
    const idsToSave = unlockedSlots.map((s) => s._id);
    if (idsToSave.length > 0) {
      profile.savedAvailableSlotIds = idsToSave;
      await AvailabilitySlot.updateMany(
        { _id: { $in: idsToSave } },
        { $set: { status: SLOT_STATUS.LOCKED_AVAILABLE, lockedAt: new Date() } }
      );
    }
  } else {
    profile.isCurrentlyFree = !profile.activeInterviewId && !profile.emergencyMode;
    const savedIds = profile.savedAvailableSlotIds || [];
    if (savedIds.length > 0) {
      await AvailabilitySlot.updateMany(
        {
          _id: { $in: savedIds },
          interviewerId: profile._id,
          status: SLOT_STATUS.LOCKED_AVAILABLE,
        },
        { $set: { status: SLOT_STATUS.UNLOCKED } }
      );
      profile.savedAvailableSlotIds = [];
    }
  }

  await profile.save();
  await tryActivateOnboardedInterviewer(userId);
  return profile.toObject();
}

async function createSlot(userId, payload) {
  const profile = await InterviewerProfile.findOne({ userId }).lean();
  if (!profile) {
    throw new NotFoundError('Interviewer profile not found');
  }

  const slot = await AvailabilitySlot.create({
    interviewerId: profile._id,
    label: payload.label,
    startTime: payload.startTime,
    endTime: payload.endTime,
    status: SLOT_STATUS.UNLOCKED,
  });

  await tryActivateOnboardedInterviewer(userId);
  return slot.toObject();
}

async function toggleSlotLock(userId, slotId, lock) {
  const profile = await InterviewerProfile.findOne({ userId }).lean();
  if (!profile) {
    throw new NotFoundError('Interviewer profile not found');
  }

  const slot = await AvailabilitySlot.findOne({ _id: slotId, interviewerId: profile._id });
  if (!slot) {
    throw new NotFoundError('Availability slot not found');
  }

  if (slot.status === SLOT_STATUS.BOOKED) {
    throw new ConflictError('Cannot lock/unlock a slot that currently has an active interview.');
  }

  slot.status = lock ? SLOT_STATUS.LOCKED_AVAILABLE : SLOT_STATUS.UNLOCKED;
  if (lock) {
    slot.lockedAt = new Date();
  }
  await slot.save();

  if (!lock) {
    await tryActivateOnboardedInterviewer(userId);
  }

  return slot.toObject();
}

async function triggerEmergencyCancel(interviewerId, reason, actor) {
  const profile = await InterviewerProfile.findById(interviewerId);
  if (!profile) {
    throw new NotFoundError('Interviewer not found');
  }

  profile.emergencyMode = true;
  profile.emergencyReason = reason;
  profile.isCurrentlyFree = true;
  profile.activeInterviewId = null;
  await profile.save();

  await AvailabilitySlot.updateMany(
    {
      interviewerId: profile._id,
      status: { $in: [SLOT_STATUS.LOCKED_AVAILABLE, SLOT_STATUS.UNLOCKED, SLOT_STATUS.BOOKED] },
    },
    { $set: { status: SLOT_STATUS.CANCELLED, assignedInterviewId: null } }
  );

  const affectedInterviews = await Interview.find({
    interviewerId: profile._id,
    status: { $in: [INTERVIEW_STATUS.SCHEDULED, INTERVIEW_STATUS.IN_PROGRESS] },
  });

  const affectedCandidateIds = [];
  const reroutingRecommendations = [];

  for (const interview of affectedInterviews) {
    interview.status = INTERVIEW_STATUS.CANCELLED_EMERGENCY;
    interview.endedAt = new Date();
    interview.cancellationReason = reason;
    await interview.save();

    await Room.findOneAndUpdate(
      { _id: interview.roomId, status: ROOM_STATUS.OCCUPIED },
      { $set: { status: ROOM_STATUS.AVAILABLE, currentInterviewId: null } }
    );

    await CandidateProfile.findByIdAndUpdate(interview.candidateId, {
      $set: {
        status: CANDIDATE_STATUS.WAITING,
        queueEnteredAt: new Date(),
        assignedInterviewId: null,
        assignedRoomId: null,
        assignedFloor: null,
        assignedCabin: '',
      },
    });

    await RoundLog.create({
      candidateId: interview.candidateId,
      interviewId: interview._id,
      round: interview.round,
      eventType: 'INTERVIEWER_EMERGENCY',
      summary: `Interviewer ${profile.fullName} triggered emergency cancellation. Candidate auto-requeued for ${interview.round}.`,
      actorName: actor.name,
      actorRole: actor.role,
      metadata: { reason },
    });

    affectedCandidateIds.push(interview.candidateId.toString());
  }

  await recomputeQueuePositions();

  for (const candidateId of affectedCandidateIds) {
    const rec = await getSmartRecommendations(candidateId);
    reroutingRecommendations.push({
      candidateId,
      candidateName: rec.candidate.fullName,
      round: rec.candidate.currentRound,
      topSuggestion: rec.suggestions[0] || null,
      suggestionCount: rec.suggestions.length,
    });
  }

  return {
    interviewerId: profile._id.toString(),
    interviewerName: profile.fullName,
    emergencyMode: true,
    cancelledInterviewsCount: affectedInterviews.length,
    affectedCandidateIds,
    reroutingRecommendations,
  };
}

async function resolveEmergency(interviewerId) {
  const profile = await InterviewerProfile.findByIdAndUpdate(
    interviewerId,
    { $set: { emergencyMode: false, emergencyReason: '', isCurrentlyFree: true } },
    { new: true }
  ).lean();

  if (!profile) {
    throw new NotFoundError('Interviewer not found');
  }
  return profile;
}

module.exports = {
  getInterviewerDashboard,
  listInterviewers,
  updateInterviewerProfile,
  createSlot,
  toggleSlotLock,
  setUnavailableForDay,
  triggerEmergencyCancel,
  resolveEmergency,
};
