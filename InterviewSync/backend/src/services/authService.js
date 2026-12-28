const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const env = require('../config/env');
const User = require('../models/User');
const CandidateProfile = require('../models/CandidateProfile');
const InterviewerProfile = require('../models/InterviewerProfile');
const { ROLES, USER_STATUS, ROUNDS, CANDIDATE_STATUS } = require('../constants/domain');
const { AuthError, ConflictError, NotFoundError } = require('../utils/errors');
const { normalizeSkillList } = require('../utils/skills');
const { refreshDuplicateFlags, recomputeQueuePositions } = require('./candidateService');

function signToken(user) {
  return jwt.sign({ sub: user._id.toString(), role: user.role }, env.jwtSecret, {
    expiresIn: env.jwtExpiresIn,
  });
}

function sanitizeUser(user) {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: user.role,
    phone: user.phone || '',
    status: user.status || (user.isActive === false ? USER_STATUS.DISABLED : USER_STATUS.ACTIVE),
    mustChangePassword: Boolean(user.mustChangePassword),
    onboardingPending: Boolean(user.onboardingPending),
  };
}

async function getProfileForUser(user) {
  if (user.role === ROLES.CANDIDATE) {
    return CandidateProfile.findOne({ userId: user._id }).lean();
  }
  if (user.role === ROLES.INTERVIEWER) {
    return InterviewerProfile.findOne({ userId: user._id }).lean();
  }
  return null;
}

/**
 * Public self-registration ALWAYS creates a CANDIDATE account.
 * Any `role` field supplied by the client is strictly ignored to prevent privilege escalation.
 */
async function registerUser(payload) {
  const email = payload.email.toLowerCase();
  const existing = await User.findOne({ email }).lean();
  if (existing) {
    throw new ConflictError('An account with this email already exists');
  }

  const passwordHash = await bcrypt.hash(payload.password, 10);
  const user = await User.create({
    name: payload.name,
    email,
    passwordHash,
    role: ROLES.CANDIDATE,
    status: USER_STATUS.ACTIVE,
    isActive: true,
    phone: payload.phone || '',
    collegeName: payload.collegeName || '',
  });

  await CandidateProfile.create({
    userId: user._id,
    fullName: payload.name,
    email,
    phone: payload.phone || '',
    collegeName: payload.collegeName || '',
    primaryTechStack: normalizeSkillList(payload.primaryTechStack),
    secondaryTechStack: normalizeSkillList(payload.secondaryTechStack),
    currentRound: ROUNDS.TECH_1,
    status: CANDIDATE_STATUS.WAITING,
    queueEnteredAt: new Date(),
  });

  await refreshDuplicateFlags();
  await recomputeQueuePositions();

  const profile = await getProfileForUser(user);
  return {
    token: signToken(user),
    user: sanitizeUser(user),
    profile,
  };
}

async function loginUser({ email, password }) {
  const normalizedEmail = email.toLowerCase();
  const user = await User.findOne({ email: normalizedEmail }).select('+passwordHash');

  if (!user) {
    throw new AuthError('Invalid email or password');
  }

  const isDisabled = user.status === USER_STATUS.DISABLED || user.isActive === false;
  if (isDisabled && !user.onboardingPending) {
    throw new AuthError('This account has been disabled. Contact an administrator.');
  }

  const passwordMatches = await bcrypt.compare(password, user.passwordHash);
  if (!passwordMatches) {
    throw new AuthError('Invalid email or password');
  }

  const profile = await getProfileForUser(user);
  return {
    token: signToken(user),
    user: sanitizeUser(user),
    profile,
  };
}

async function getCurrentSession(userId) {
  const user = await User.findById(userId).lean();
  if (!user) {
    throw new NotFoundError('User account not found');
  }
  const profile = await getProfileForUser(user);
  return {
    user: sanitizeUser(user),
    profile,
  };
}

async function changePassword(userId, { newPassword }) {
  const user = await User.findById(userId).select('+passwordHash');
  if (!user) {
    throw new NotFoundError('User account not found');
  }

  const sameAsCurrent = await bcrypt.compare(newPassword, user.passwordHash);
  if (sameAsCurrent) {
    throw new ConflictError('New password must be different from your temporary password.');
  }

  user.passwordHash = await bcrypt.hash(newPassword, 10);
  user.mustChangePassword = false;

  // Auto-activate onboarded HR immediately, or Interviewer if they already marked availability.
  if (user.onboardingPending) {
    if (user.role === ROLES.HR) {
      user.onboardingPending = false;
      user.status = USER_STATUS.ACTIVE;
      user.isActive = true;
    } else if (user.role === ROLES.INTERVIEWER) {
      const ivProfile = await InterviewerProfile.findOne({ userId: user._id })
        .select('_id floor wing cabin eligibleRounds unavailableForDay activeInterviewId')
        .lean();
      if (ivProfile) {
        const hasLocation =
          ivProfile.floor !== null &&
          ivProfile.floor !== undefined &&
          Boolean(ivProfile.wing) &&
          String(ivProfile.cabin || '').trim().length > 0;
        const hasRounds =
          Array.isArray(ivProfile.eligibleRounds) && ivProfile.eligibleRounds.length > 0;
        const AvailabilitySlot = require('../models/AvailabilitySlot');
        const hasUnlocked = await AvailabilitySlot.exists({
          interviewerId: ivProfile._id,
          status: 'UNLOCKED',
        });
        if (hasLocation && hasRounds && (hasUnlocked || ivProfile.unavailableForDay)) {
          user.onboardingPending = false;
          user.status = USER_STATUS.ACTIVE;
          user.isActive = true;
          if (!ivProfile.unavailableForDay && !ivProfile.activeInterviewId) {
            await InterviewerProfile.findByIdAndUpdate(ivProfile._id, {
              $set: { isCurrentlyFree: true },
            });
          }
        }
      }
    }
  }
  await user.save();

  const profile = await getProfileForUser(user);
  return {
    user: sanitizeUser(user),
    profile,
  };
}

module.exports = {
  registerUser,
  loginUser,
  getCurrentSession,
  changePassword,
  sanitizeUser,
};
