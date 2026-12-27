const bcrypt = require('bcryptjs');
const { runWithOptionalTransaction } = require('../config/db');
const User = require('../models/User');
const CandidateProfile = require('../models/CandidateProfile');
const InterviewerProfile = require('../models/InterviewerProfile');
const AvailabilitySlot = require('../models/AvailabilitySlot');
const Interview = require('../models/Interview');
const Room = require('../models/Room');
const RoundLog = require('../models/RoundLog');
const {
  ROLES,
  USER_STATUS,
  ROUNDS,
  CANDIDATE_STATUS,
  INTERVIEW_STATUS,
  ROOM_STATUS,
  SLOT_STATUS,
} = require('../constants/domain');
const { ConflictError, NotFoundError, ValidationError } = require('../utils/errors');
const { normalizeSkillList } = require('../utils/skills');
const { refreshDuplicateFlags, recomputeQueuePositions } = require('./candidateService');
const { sanitizeUser } = require('./authService');

async function countActiveAdmins(excludeUserId = null) {
  const query = {
    role: ROLES.ADMIN,
    status: USER_STATUS.ACTIVE,
  };
  if (excludeUserId) {
    query._id = { $ne: excludeUserId };
  }
  return User.countDocuments(query);
}

async function getMissingProfileSteps(user, interviewerProfile = null, availableSlotCount = null) {
  const missing = [];
  if (![ROLES.HR, ROLES.INTERVIEWER].includes(user.role)) {
    return missing;
  }
  if (user.mustChangePassword) {
    missing.push('change temporary password');
  }
  if (user.role === ROLES.INTERVIEWER) {
    const iv =
      interviewerProfile ||
      (await InterviewerProfile.findOne({ userId: user._id })
        .select('floor wing cabin eligibleRounds unavailableForDay')
        .lean());

    if (
      !iv ||
      iv.floor === null ||
      iv.floor === undefined ||
      !iv.wing ||
      !String(iv.cabin || '').trim()
    ) {
      missing.push('set floor, wing & cabin');
    }
    if (!iv || !Array.isArray(iv.eligibleRounds) || iv.eligibleRounds.length === 0) {
      missing.push('select eligible round(s)');
    }

    let unlockedCount = availableSlotCount;
    if (unlockedCount === null) {
      unlockedCount = iv
        ? await AvailabilitySlot.countDocuments({
            interviewerId: iv._id,
            status: SLOT_STATUS.UNLOCKED,
          })
        : 0;
    }
    if (unlockedCount === 0 && !iv?.unavailableForDay) {
      missing.push('mark availability for today');
    }
  }
  return missing;
}

async function listUsers(excludeUserId = null) {
  const userQuery = excludeUserId ? { _id: { $ne: excludeUserId } } : {};
  const [users, candidates, interviewers, unlockedSlots] = await Promise.all([
    User.find(userQuery).sort({ role: 1, createdAt: -1 }).lean(),
    CandidateProfile.find()
      .select('userId isDuplicateFlag duplicateReasons currentRound status')
      .lean(),
    InterviewerProfile.find()
      .select('userId floor wing cabin eligibleRounds isCurrentlyFree emergencyMode unavailableForDay')
      .lean(),
    AvailabilitySlot.find({ status: SLOT_STATUS.UNLOCKED })
      .select('interviewerId')
      .lean(),
  ]);

  const candidateByUserId = new Map(candidates.map((c) => [c.userId.toString(), c]));
  const interviewerByUserId = new Map(interviewers.map((i) => [i.userId.toString(), i]));
  const unlockedCountByIvId = new Map();
  for (const s of unlockedSlots) {
    const key = s.interviewerId.toString();
    unlockedCountByIvId.set(key, (unlockedCountByIvId.get(key) || 0) + 1);
  }

  return Promise.all(
    users.map(async (user) => {
      const id = user._id.toString();
      const candidate = candidateByUserId.get(id) || null;
      const interviewer = interviewerByUserId.get(id) || null;
      const unlockedCount = interviewer
        ? unlockedCountByIvId.get(interviewer._id.toString()) || 0
        : 0;
      const missingProfileSteps = await getMissingProfileSteps(user, interviewer, unlockedCount);
      return {
        ...sanitizeUser(user),
        createdAt: user.createdAt,
        profileComplete: missingProfileSteps.length === 0,
        missingProfileSteps,
        isDuplicateFlag: Boolean(candidate?.isDuplicateFlag),
        duplicateReasons: candidate?.duplicateReasons || [],
        candidateSummary: candidate
          ? { currentRound: candidate.currentRound, status: candidate.status }
          : null,
        interviewerSummary: interviewer
          ? {
              floor: interviewer.floor,
              wing: interviewer.wing || '',
              cabin: interviewer.cabin,
              isCurrentlyFree: interviewer.isCurrentlyFree,
              emergencyMode: interviewer.emergencyMode,
              unavailableForDay: Boolean(interviewer.unavailableForDay),
            }
          : null,
      };
    })
  );
}

async function createUserByAdmin(payload, actor) {
  const email = payload.email.toLowerCase();
  const existing = await User.findOne({ email }).lean();
  if (existing) {
    throw new ConflictError('An account with this email already exists');
  }

  const requiresOnboarding = [ROLES.HR, ROLES.INTERVIEWER].includes(payload.role);
  const initialStatus = requiresOnboarding
    ? USER_STATUS.DISABLED
    : payload.status || USER_STATUS.ACTIVE;

  const passwordHash = await bcrypt.hash(payload.password, 10);
  const user = await User.create({
    name: payload.name,
    email,
    passwordHash,
    role: payload.role,
    phone: payload.phone || '',
    status: initialStatus,
    mustChangePassword: true,
    onboardingPending: requiresOnboarding,
    isActive: initialStatus === USER_STATUS.ACTIVE,
  });

  if (payload.role === ROLES.CANDIDATE) {
    await CandidateProfile.create({
      userId: user._id,
      fullName: payload.name,
      email,
      phone: payload.phone || '',
      primaryTechStack: normalizeSkillList(payload.primaryTechStack),
      secondaryTechStack: normalizeSkillList(payload.secondaryTechStack),
      currentRound: ROUNDS.TECH_1,
      status: CANDIDATE_STATUS.WAITING,
      queueEnteredAt: new Date(),
    });
    await refreshDuplicateFlags();
    await recomputeQueuePositions();
  } else if (payload.role === ROLES.INTERVIEWER) {
    await InterviewerProfile.create({
      userId: user._id,
      fullName: payload.name,
      email,
      floor: payload.floor ?? null,
      wing: payload.wing || '',
      cabin: payload.cabin || '',
      preferredStacks: normalizeSkillList(payload.preferredStacks),
      eligibleRounds: Array.isArray(payload.eligibleRounds) ? payload.eligibleRounds : [],
      isCurrentlyFree: false,
      unavailableForDay: false,
      emergencyMode: false,
    });
  }

  await RoundLog.create({
    candidateId: user._id,
    round: ROUNDS.GENERAL_HR,
    eventType: 'ADMIN_USER_CREATED',
    summary: `Admin created user ${user.email} with role ${user.role}.`,
    actorName: actor.name,
    actorRole: actor.role,
  }).catch(() => {});

  return sanitizeUser(user);
}

async function updateUserByAdmin(targetUserId, payload, actor) {
  const user = await User.findById(targetUserId);
  if (!user) {
    throw new NotFoundError('User not found');
  }

  const isSelf = user._id.toString() === actor._id.toString();
  const nextRole = payload.role ?? user.role;
  const nextStatus = payload.status ?? user.status ?? USER_STATUS.ACTIVE;

  if (isSelf && nextStatus === USER_STATUS.DISABLED) {
    throw new ValidationError('Administrators cannot disable their own account.');
  }
  if (isSelf && nextRole !== ROLES.ADMIN) {
    throw new ValidationError('Administrators cannot remove their own ADMIN role.');
  }

  const wasActiveAdmin =
    user.role === ROLES.ADMIN && (user.status || USER_STATUS.ACTIVE) === USER_STATUS.ACTIVE;
  const willRemainActiveAdmin =
    nextRole === ROLES.ADMIN && nextStatus === USER_STATUS.ACTIVE;

  if (wasActiveAdmin && !willRemainActiveAdmin) {
    const remainingAdmins = await countActiveAdmins(user._id);
    if (remainingAdmins === 0) {
      throw new ConflictError('Cannot demote or disable the last active ADMIN account.');
    }
  }

  // Prevent admin from enabling HR/Interviewer before they finish onboarding.
  if (nextStatus === USER_STATUS.ACTIVE && [ROLES.HR, ROLES.INTERVIEWER].includes(nextRole)) {
    const missingSteps = await getMissingProfileSteps({ ...user.toObject(), role: nextRole });
    if (missingSteps.length > 0) {
      throw new ConflictError(
        `Cannot enable ${user.email}: user has not completed their profile yet (pending: ${missingSteps.join(', ')}).`
      );
    }
    user.onboardingPending = false;
  }

  if (payload.name !== undefined) user.name = payload.name;
  if (payload.phone !== undefined) user.phone = payload.phone;
  user.role = nextRole;
  user.status = nextStatus;
  user.isActive = nextStatus === USER_STATUS.ACTIVE;
  await user.save();

  // Ensure a matching profile exists if promoted to CANDIDATE or INTERVIEWER.
  if (nextRole === ROLES.CANDIDATE) {
    const existingCandidate = await CandidateProfile.findOne({ userId: user._id });
    if (!existingCandidate) {
      await CandidateProfile.create({
        userId: user._id,
        fullName: user.name,
        email: user.email,
        phone: user.phone || '',
        currentRound: ROUNDS.TECH_1,
        status: CANDIDATE_STATUS.WAITING,
      });
      await refreshDuplicateFlags();
      await recomputeQueuePositions();
    }
  } else if (nextRole === ROLES.INTERVIEWER) {
    const existingInterviewer = await InterviewerProfile.findOne({ userId: user._id });
    if (!existingInterviewer) {
      await InterviewerProfile.create({
        userId: user._id,
        fullName: user.name,
        email: user.email,
        floor: null,
        cabin: '',
        preferredStacks: [],
        eligibleRounds: [],
        isCurrentlyFree: false,
        unavailableForDay: false,
      });
    }
  }

  return sanitizeUser(user);
}

async function deleteUserByAdmin(targetUserId, actor) {
  const result = await runWithOptionalTransaction(async (session) => {
    const opts = session ? { session } : undefined;
    const user = await User.findById(targetUserId).session(session || null);
    if (!user) {
      throw new NotFoundError('User not found');
    }

    if (user._id.toString() === actor._id.toString()) {
      throw new ValidationError('Administrators cannot delete their own account.');
    }

    if (user.role === ROLES.ADMIN) {
      const remainingAdmins = await countActiveAdmins(user._id);
      if (remainingAdmins === 0) {
        throw new ConflictError('Cannot delete the last active ADMIN account.');
      }
    }

    const candidateProfile = await CandidateProfile.findOne({ userId: user._id }).session(session || null);
    const interviewerProfile = await InterviewerProfile.findOne({ userId: user._id }).session(session || null);

    // Release any active locks so deleting a user never leaves orphaned rooms or slots.
    if (candidateProfile) {
      const activeInterviews = await Interview.find({
        candidateId: candidateProfile._id,
        status: { $in: [INTERVIEW_STATUS.SCHEDULED, INTERVIEW_STATUS.IN_PROGRESS] },
      }).session(session || null);

      for (const interview of activeInterviews) {
        interview.status = INTERVIEW_STATUS.CANCELLED_EMERGENCY;
        interview.endedAt = new Date();
        interview.cancellationReason = 'Candidate account deleted by administrator';
        await interview.save(opts);

        await Promise.all([
          Room.findOneAndUpdate(
            { _id: interview.roomId, status: ROOM_STATUS.OCCUPIED },
            { $set: { status: ROOM_STATUS.AVAILABLE, currentInterviewId: null } },
            opts
          ),
          InterviewerProfile.findByIdAndUpdate(
            interview.interviewerId,
            { $set: { isCurrentlyFree: true, activeInterviewId: null } },
            opts
          ),
          AvailabilitySlot.findOneAndUpdate(
            { _id: interview.slotId, status: SLOT_STATUS.BOOKED },
            { $set: { status: SLOT_STATUS.LOCKED_AVAILABLE, assignedInterviewId: null } },
            opts
          ),
        ]);
      }
    }

    if (interviewerProfile) {
      const activeInterviews = await Interview.find({
        interviewerId: interviewerProfile._id,
        status: { $in: [INTERVIEW_STATUS.SCHEDULED, INTERVIEW_STATUS.IN_PROGRESS] },
      }).session(session || null);

      for (const interview of activeInterviews) {
        interview.status = INTERVIEW_STATUS.CANCELLED_EMERGENCY;
        interview.endedAt = new Date();
        interview.cancellationReason = 'Interviewer account deleted by administrator';
        await interview.save(opts);

        await Promise.all([
          Room.findOneAndUpdate(
            { _id: interview.roomId, status: ROOM_STATUS.OCCUPIED },
            { $set: { status: ROOM_STATUS.AVAILABLE, currentInterviewId: null } },
            opts
          ),
          CandidateProfile.findByIdAndUpdate(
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
            opts
          ),
        ]);
      }

      await Room.updateMany(
        {
          $or: [
            { panelMembers: interviewerProfile._id },
            { pendingInvites: interviewerProfile._id },
          ],
        },
        {
          $pull: {
            panelMembers: interviewerProfile._id,
            pendingInvites: interviewerProfile._id,
          },
        },
        opts
      );
      await Room.updateMany(
        { createdByInterviewerId: interviewerProfile._id },
        { $set: { createdByInterviewerId: null } },
        opts
      );
      await AvailabilitySlot.deleteMany({ interviewerId: interviewerProfile._id }, opts);
    }

    await Promise.all([
      CandidateProfile.deleteOne({ userId: user._id }, opts),
      InterviewerProfile.deleteOne({ userId: user._id }, opts),
      User.deleteOne({ _id: user._id }, opts),
    ]);

    await RoundLog.create(
      [
        {
          candidateId: actor._id,
          round: ROUNDS.GENERAL_HR,
          eventType: 'ADMIN_USER_DELETED',
          summary: `Admin deleted user ${user.email} (${user.role}) and released any open locks.`,
          actorName: actor.name,
          actorRole: actor.role,
        },
      ],
      session ? { session } : undefined
    );

    return { deletedUserId: targetUserId, email: user.email };
  });

  // Run derived flag & queue recalculations AFTER the transaction commits to avoid write-conflict locks.
  await Promise.all([refreshDuplicateFlags(), recomputeQueuePositions()]);

  return result;
}

async function getUserDetailsForAdmin(targetUserId) {
  const user = await User.findById(targetUserId).lean();
  if (!user) {
    throw new NotFoundError('User not found');
  }

  const base = sanitizeUser(user);

  if (user.role === ROLES.CANDIDATE) {
    const profile = await CandidateProfile.findOne({ userId: user._id })
      .populate('assignedRoomId', 'name code floor cabin roomType')
      .lean();

    if (!profile) {
      return { user: base, profile: null, interviews: [], queuedFor: [], auditLogs: [] };
    }

    const [interviews, auditLogs] = await Promise.all([
      Interview.find({ candidateId: profile._id })
        .populate('interviewerId', 'fullName email floor cabin')
        .populate('panelMembers.interviewerId', 'fullName email')
        .populate('roomId', 'name code floor cabin roomType')
        .sort({ createdAt: -1 })
        .lean(),
      RoundLog.find({ candidateId: profile._id })
        .sort({ createdAt: -1 })
        .limit(40)
        .lean(),
    ]);

    return {
      user: base,
      profile,
      interviews,
      queuedFor: interviews.filter((i) => i.status === INTERVIEW_STATUS.QUEUED),
      auditLogs,
    };
  }

  if (user.role === ROLES.INTERVIEWER) {
    const profile = await InterviewerProfile.findOne({ userId: user._id }).lean();
    if (!profile) {
      return { user: base, profile: null, slots: [], interviews: [], queuedCandidates: [] };
    }

    const [slots, interviews] = await Promise.all([
      AvailabilitySlot.find({ interviewerId: profile._id }).sort({ startTime: 1 }).lean(),
      Interview.find({
        $or: [{ interviewerId: profile._id }, { 'panelMembers.interviewerId': profile._id }],
      })
        .populate('candidateId', 'fullName email currentRound status primaryTechStack')
        .populate('roomId', 'name code floor cabin roomType')
        .sort({ createdAt: -1 })
        .lean(),
    ]);

    return {
      user: base,
      profile,
      slots,
      activeInterviews: interviews.filter((i) =>
        [INTERVIEW_STATUS.SCHEDULED, INTERVIEW_STATUS.IN_PROGRESS].includes(i.status)
      ),
      queuedCandidates: interviews
        .filter((i) => i.status === INTERVIEW_STATUS.QUEUED)
        .sort((a, b) => (a.roomQueuePosition || 0) - (b.roomQueuePosition || 0)),
      conductedInterviews: interviews.filter((i) => i.status === INTERVIEW_STATUS.COMPLETED),
      allInterviews: interviews,
    };
  }

  const auditLogs = await RoundLog.find({ actorName: user.name })
    .sort({ createdAt: -1 })
    .limit(50)
    .lean();

  return {
    user: base,
    auditLogs,
  };
}

async function listAuditLogs(limit = 50) {
  return RoundLog.find()
    .sort({ createdAt: -1 })
    .limit(Math.min(Number(limit) || 50, 200))
    .lean();
}

module.exports = {
  listUsers,
  getUserDetailsForAdmin,
  createUserByAdmin,
  updateUserByAdmin,
  deleteUserByAdmin,
  listAuditLogs,
};
