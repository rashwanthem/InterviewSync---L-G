const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const env = require('../config/env');
const User = require('../models/User');
const CandidateProfile = require('../models/CandidateProfile');
const InterviewerProfile = require('../models/InterviewerProfile');
const { ROLES, ROUNDS, CANDIDATE_STATUS } = require('../constants/domain');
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
    role: payload.role,
    phone: payload.phone || '',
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
      floor: payload.floor || 2,
      cabin: payload.cabin || '201',
      preferredStacks: normalizeSkillList(payload.preferredStacks),
      eligibleRounds: payload.eligibleRounds || [ROUNDS.TECH_1],
      isCurrentlyFree: true,
      emergencyMode: false,
    });
  }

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

  if (!user || !user.isActive) {
    throw new AuthError('Invalid email or password');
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

module.exports = {
  registerUser,
  loginUser,
  getCurrentSession,
};
