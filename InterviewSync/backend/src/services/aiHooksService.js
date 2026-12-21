const env = require('../config/env');
const CandidateProfile = require('../models/CandidateProfile');
const Interview = require('../models/Interview');
const InterviewerProfile = require('../models/InterviewerProfile');
const { AVERAGE_ROUND_MINUTES, CANDIDATE_STATUS } = require('../constants/domain');
const { NotFoundError } = require('../utils/errors');

function getAiMode() {
  return env.llmApiKey ? 'llm-configured' : 'rule-based-stub';
}

function buildFeedbackSummary(candidate, completedInterviews) {
  if (completedInterviews.length === 0) {
    return {
      mode: getAiMode(),
      candidateId: candidate._id.toString(),
      candidateName: candidate.fullName,
      headline: 'No completed evaluation rounds yet.',
      averageScores: { technical: 0, communication: 0, problemSolving: 0 },
      strengths: [],
      concerns: [],
      recommendation: `Proceed with ${candidate.currentRound} evaluation.`,
    };
  }

  let techTotal = 0;
  let commTotal = 0;
  let psTotal = 0;
  const strengths = [];
  const concerns = [];

  for (const interview of completedInterviews) {
    const fb = interview.feedback;
    techTotal += fb.technicalScore;
    commTotal += fb.communicationScore;
    psTotal += fb.problemSolvingScore;
    if (fb.strengths) strengths.push(`[${interview.round}] ${fb.strengths}`);
    if (fb.concerns) concerns.push(`[${interview.round}] ${fb.concerns}`);
  }

  const count = completedInterviews.length;
  const avgTech = Number((techTotal / count).toFixed(1));
  const avgComm = Number((commTotal / count).toFixed(1));
  const avgPs = Number((psTotal / count).toFixed(1));
  const overall = Number(((avgTech + avgComm + avgPs) / 3).toFixed(1));

  let recommendation = 'Continue panel review before final offer decision.';
  if (overall >= 4.0) {
    recommendation = 'Strong hire signal across completed rounds.';
  } else if (overall < 2.8) {
    recommendation = 'Below hiring bar across completed rounds; recommend closing loop.';
  }

  return {
    mode: getAiMode(),
    note: env.llmApiKey
      ? 'LLM key detected; ready to delegate to provider adapter.'
      : 'Rule-based mock summary active until LLM_API_KEY is configured.',
    candidateId: candidate._id.toString(),
    candidateName: candidate.fullName,
    roundsSummarized: count,
    headline: `Overall score ${overall}/5 across ${count} completed round(s).`,
    averageScores: {
      technical: avgTech,
      communication: avgComm,
      problemSolving: avgPs,
    },
    strengths,
    concerns,
    recommendation,
  };
}

async function summarizeCandidateFeedback(candidateId) {
  const candidate = await CandidateProfile.findById(candidateId).lean();
  if (!candidate) {
    throw new NotFoundError('Candidate not found');
  }

  const completed = await Interview.find({
    candidateId,
    feedback: { $ne: null },
  })
    .sort({ endedAt: 1 })
    .lean();

  return buildFeedbackSummary(candidate, completed);
}

function generateQuestionsFromProfile(candidate) {
  const skills = candidate.primaryTechStack.length
    ? candidate.primaryTechStack
    : ['Full-Stack Fundamentals'];
  const questions = [];

  for (const skill of skills.slice(0, 4)) {
    questions.push({
      category: skill,
      question: `Walk through a production bug or performance bottleneck you solved using ${skill}. What trade-offs did you evaluate?`,
      difficulty: 'Medium',
    });
  }

  if (candidate.links?.github) {
    questions.push({
      category: 'GitHub Repository Deep-Dive',
      question: `Reviewing ${candidate.links.github}: explain the architecture of your most recent project and how you would scale it to 10x traffic.`,
      difficulty: 'Hard',
    });
  }

  if (candidate.links?.portfolio) {
    questions.push({
      category: 'Live Project',
      question: `In your deployed project (${candidate.links.portfolio}), how do you handle API failures, authentication expiry, and state synchronization?`,
      difficulty: 'Medium',
    });
  }

  if (candidate.links?.leetcode) {
    questions.push({
      category: 'Problem Solving',
      question: `Describe a graph or dynamic programming problem you recently solved and how you optimized its space complexity.`,
      difficulty: 'Medium',
    });
  }

  return {
    mode: getAiMode(),
    note: env.llmApiKey
      ? 'LLM key detected; ready to delegate to provider adapter.'
      : 'Rule-based question stub active until LLM_API_KEY is configured.',
    candidateId: candidate._id.toString(),
    candidateName: candidate.fullName,
    questions,
  };
}

async function generateProjectQuestions(candidateId) {
  const candidate = await CandidateProfile.findById(candidateId).lean();
  if (!candidate) {
    throw new NotFoundError('Candidate not found');
  }
  return generateQuestionsFromProfile(candidate);
}

async function predictWaitTime(candidateId) {
  const candidate = await CandidateProfile.findById(candidateId).lean();
  if (!candidate) {
    throw new NotFoundError('Candidate not found');
  }

  if (candidate.status !== CANDIDATE_STATUS.WAITING) {
    return {
      mode: getAiMode(),
      candidateId: candidate._id.toString(),
      estimatedMinutes: 0,
      confidence: 'high',
      reason: `Candidate is currently ${candidate.status}, not in the waiting queue.`,
    };
  }

  const [eligibleInterviewers, queueAhead] = await Promise.all([
    InterviewerProfile.countDocuments({
      emergencyMode: false,
      eligibleRounds: candidate.currentRound,
    }),
    CandidateProfile.countDocuments({
      status: CANDIDATE_STATUS.WAITING,
      currentRound: candidate.currentRound,
      queueEnteredAt: { $lt: candidate.queueEnteredAt },
    }),
  ]);

  const effectivePanels = Math.max(eligibleInterviewers, 1);
  const batches = Math.floor(queueAhead / effectivePanels) + 1;
  const estimatedMinutes = Math.max(5, batches * AVERAGE_ROUND_MINUTES - 15);

  return {
    mode: getAiMode(),
    note: env.llmApiKey
      ? 'LLM key detected; ready to delegate to provider adapter.'
      : 'Heuristic wait-time estimator active until LLM_API_KEY is configured.',
    candidateId: candidate._id.toString(),
    currentRound: candidate.currentRound,
    queueAhead,
    eligiblePanels: effectivePanels,
    estimatedMinutes,
    rangeLabel: `${Math.max(5, estimatedMinutes - 10)}–${estimatedMinutes + 10} min`,
  };
}

module.exports = {
  summarizeCandidateFeedback,
  generateProjectQuestions,
  predictWaitTime,
  buildFeedbackSummary,
  generateQuestionsFromProfile,
};
