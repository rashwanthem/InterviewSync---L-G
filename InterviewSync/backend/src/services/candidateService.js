const CandidateProfile = require('../models/CandidateProfile');
const RoundLog = require('../models/RoundLog');
const Interview = require('../models/Interview');
const { CANDIDATE_STATUS, RESULT_VISIBILITY, ASSIGNMENT_STATUS } = require('../constants/domain');
const { NotFoundError } = require('../utils/errors');
const { normalizeSkillList } = require('../utils/skills');
const { getActiveStructure } = require('./structureService');

function normalizeEmailForDuplicateCheck(email) {
  const [local = '', domain = ''] = String(email || '').trim().toLowerCase().split('@');
  if (!domain) return '';
  const baseLocal = local.split('+')[0].replace(/\./g, '');
  return `${baseLocal}@${domain}`;
}

function normalizePhone(phone) {
  return String(phone || '').replace(/\D/g, '');
}

/**
 * Flags potential duplicate candidate records (canonical email, phone, or GitHub URL)
 * without hiding or blocking any record from HR visibility.
 */
async function refreshDuplicateFlags() {
  const candidates = await CandidateProfile.find().lean();
  const byEmail = new Map();
  const byPhone = new Map();
  const byGithub = new Map();

  for (const candidate of candidates) {
    const emailKey = normalizeEmailForDuplicateCheck(candidate.email);
    const phoneKey = normalizePhone(candidate.phone);
    const githubKey = String(candidate.links?.github || '').trim().toLowerCase().replace(/\/+$/, '');

    if (emailKey) {
      byEmail.set(emailKey, [...(byEmail.get(emailKey) || []), candidate._id.toString()]);
    }
    if (phoneKey.length >= 7) {
      byPhone.set(phoneKey, [...(byPhone.get(phoneKey) || []), candidate._id.toString()]);
    }
    if (githubKey) {
      byGithub.set(githubKey, [...(byGithub.get(githubKey) || []), candidate._id.toString()]);
    }
  }

  const bulkOps = candidates.map((candidate) => {
    const reasons = [];
    const emailKey = normalizeEmailForDuplicateCheck(candidate.email);
    const phoneKey = normalizePhone(candidate.phone);
    const githubKey = String(candidate.links?.github || '').trim().toLowerCase().replace(/\/+$/, '');

    if (emailKey && (byEmail.get(emailKey)?.length || 0) > 1) {
      reasons.push('Matching email alias detected');
    }
    if (phoneKey.length >= 7 && (byPhone.get(phoneKey)?.length || 0) > 1) {
      reasons.push('Matching phone number detected');
    }
    if (githubKey && (byGithub.get(githubKey)?.length || 0) > 1) {
      reasons.push('Matching GitHub profile URL detected');
    }

    return {
      updateOne: {
        filter: { _id: candidate._id },
        update: {
          $set: {
            isDuplicateFlag: reasons.length > 0,
            duplicateReasons: reasons,
          },
        },
      },
    };
  });

  if (bulkOps.length > 0) {
    await CandidateProfile.bulkWrite(bulkOps);
  }
}

async function recomputeQueuePositions(session = null) {
  const waitingQuery = CandidateProfile.find({ status: CANDIDATE_STATUS.WAITING })
    .sort({ queueEnteredAt: 1, createdAt: 1 })
    .select('_id');
  if (session) waitingQuery.session(session);
  const waiting = await waitingQuery.lean();

  const ops = waiting.map((candidate, index) => ({
    updateOne: {
      filter: { _id: candidate._id },
      update: { $set: { queuePosition: index + 1 } },
    },
  }));

  ops.push({
    updateMany: {
      filter: { status: { $ne: CANDIDATE_STATUS.WAITING }, queuePosition: { $ne: null } },
      update: { $set: { queuePosition: null } },
    },
  });

  if (ops.length > 0) {
    await CandidateProfile.bulkWrite(ops, session ? { session } : undefined);
  }
}

async function getCandidateRoutingByUserId(userId) {
  const candidate = await CandidateProfile.findOne({ userId })
    .populate('assignedRoomId', 'name code floor cabin roomType status')
    .populate({
      path: 'assignedInterviewId',
      select: 'round status assignmentMode assignmentStatus floor cabin matchScore scheduledAt startedAt delayGraceUntil interviewerId',
      populate: { path: 'interviewerId', select: 'fullName floor cabin' },
    })
    .lean();

  if (!candidate) {
    throw new NotFoundError('Candidate profile not found');
  }

  const completedInterviews = await Interview.find({
    candidateId: candidate._id,
    status: 'COMPLETED',
  })
    .populate('interviewerId', 'fullName')
    .populate('panelMembers.interviewerId', 'fullName')
    .sort({ endedAt: 1, createdAt: 1 })
    .lean();

  const isReleased = candidate.resultVisibility === RESULT_VISIBILITY.RELEASED;
  const isTerminalOutcome =
    candidate.status === CANDIDATE_STATUS.SELECTED ||
    candidate.status === CANDIDATE_STATUS.REJECTED;

  // Location Privacy Gate: hide floor/cabin/room details until interviewer explicitly ACCEPTS.
  const assignedInterview = candidate.assignedInterviewId;
  const awaitingConfirmation =
    Boolean(assignedInterview) &&
    assignedInterview.assignmentStatus === ASSIGNMENT_STATUS.PENDING_INTERVIEWER_ACCEPTANCE;

  // If HR matched the candidate to a next round AND that interviewer accepted,
  // the candidate implicitly knows they cleared the prior completed round(s).
  const hasAcceptedNextRound =
    Boolean(assignedInterview) &&
    !awaitingConfirmation &&
    (assignedInterview.assignmentStatus === ASSIGNMENT_STATUS.ACCEPTED ||
      assignedInterview.status === 'IN_PROGRESS');

  const completedRounds = completedInterviews.map((interview) => {
    const namesSet = new Set();
    if (interview.interviewerId?.fullName) {
      namesSet.add(interview.interviewerId.fullName);
    }
    for (const pm of interview.panelMembers || []) {
      if (pm.interviewerId?.fullName) {
        namesSet.add(pm.interviewerId.fullName);
      }
    }

    const canRevealThisRound = isReleased || hasAcceptedNextRound;
    return {
      id: interview._id.toString(),
      round: interview.round,
      interviewers: Array.from(namesSet),
      result: canRevealThisRound
        ? interview.feedback?.verdict || 'COMPLETED'
        : 'PENDING_HR_RELEASE',
      feedback:
        isReleased && interview.feedback
          ? {
              comments: interview.feedback.comments,
              strengths: interview.feedback.strengths || '',
              concerns: interview.feedback.concerns || '',
              technicalScore: interview.feedback.technicalScore,
              communicationScore: interview.feedback.communicationScore,
              problemSolvingScore: interview.feedback.problemSolvingScore,
            }
          : null,
      completedAt: interview.endedAt || interview.updatedAt,
    };
  });

  // Mask final selection/rejection outcomes until HR explicitly releases results.
  const lastCompletedRound = completedInterviews[0]?.round || null;
  const visibleCurrentRound =
    !isReleased && !hasAcceptedNextRound && lastCompletedRound
      ? lastCompletedRound
      : candidate.currentRound;

  const sanitizedCandidate = {
    ...candidate,
    currentRound: visibleCurrentRound,
    resultVisibility: candidate.resultVisibility || RESULT_VISIBILITY.HIDDEN,
    resultStatus: isReleased ? candidate.status : 'PENDING_HR_RELEASE',
    status: !isReleased && isTerminalOutcome ? 'PENDING_HR_RELEASE' : candidate.status,
    routingStatus: awaitingConfirmation
      ? 'AWAITING_INTERVIEWER_CONFIRMATION'
      : assignedInterview
      ? 'CONFIRMED'
      : 'WAITING_IN_QUEUE',
    assignedFloor: awaitingConfirmation ? null : candidate.assignedFloor,
    assignedWing: awaitingConfirmation ? '' : assignedInterview?.wing || '',
    assignedCabin: awaitingConfirmation ? '' : candidate.assignedCabin,
    assignedRoomId: awaitingConfirmation ? null : candidate.assignedRoomId,
    assignedInterviewId: awaitingConfirmation ? null : assignedInterview,
  };

  const activeStructure = await getActiveStructure();

  return {
    candidate: sanitizedCandidate,
    completedRounds,
    activeStructure: activeStructure
      ? {
          name: activeStructure.name,
          rounds: [...(activeStructure.rounds || [])].sort((a, b) => a.order - b.order),
        }
      : null,
  };
}

async function updateCandidateProfile(userId, payload) {
  const candidate = await CandidateProfile.findOne({ userId });
  if (!candidate) {
    throw new NotFoundError('Candidate profile not found');
  }

  if (payload.fullName !== undefined) candidate.fullName = payload.fullName;
  if (payload.phone !== undefined) candidate.phone = payload.phone;
  if (payload.collegeName !== undefined) candidate.collegeName = payload.collegeName;
  if (payload.primaryTechStack !== undefined) {
    candidate.primaryTechStack = normalizeSkillList(payload.primaryTechStack);
  }
  if (payload.secondaryTechStack !== undefined) {
    candidate.secondaryTechStack = normalizeSkillList(payload.secondaryTechStack);
  }
  if (payload.experienceYears !== undefined) {
    candidate.experienceYears = payload.experienceYears;
  }
  if (payload.notes !== undefined) candidate.notes = payload.notes;
  if (payload.links) {
    candidate.links = {
      linkedin: payload.links.linkedin ?? candidate.links?.linkedin ?? '',
      leetcode: payload.links.leetcode ?? candidate.links?.leetcode ?? '',
      github: payload.links.github ?? candidate.links?.github ?? '',
      portfolio: payload.links.portfolio ?? candidate.links?.portfolio ?? '',
    };
  }

  await candidate.save();
  await refreshDuplicateFlags();

  return CandidateProfile.findById(candidate._id).lean();
}

async function listCandidates(filters = {}) {
  const query = {};
  if (filters.status) query.status = filters.status;
  if (filters.round) query.currentRound = filters.round;
  if (filters.duplicatesOnly === 'true') query.isDuplicateFlag = true;

  return CandidateProfile.find(query)
    .populate('assignedRoomId', 'name code floor cabin status')
    .sort({ status: 1, queuePosition: 1, queueEnteredAt: 1 })
    .lean();
}

async function getCandidateFeedbackHistory(candidateId) {
  const candidate = await CandidateProfile.findById(candidateId).lean();
  if (!candidate) {
    throw new NotFoundError('Candidate not found');
  }

  const [interviews, roundLogs] = await Promise.all([
    Interview.find({ candidateId })
      .populate('interviewerId', 'fullName email floor cabin')
      .populate('roomId', 'name code floor cabin')
      .sort({ createdAt: 1 })
      .lean(),
    RoundLog.find({ candidateId }).sort({ createdAt: -1 }).lean(),
  ]);

  return {
    candidate,
    interviews,
    roundLogs,
  };
}

module.exports = {
  refreshDuplicateFlags,
  recomputeQueuePositions,
  getCandidateRoutingByUserId,
  updateCandidateProfile,
  listCandidates,
  getCandidateFeedbackHistory,
};
