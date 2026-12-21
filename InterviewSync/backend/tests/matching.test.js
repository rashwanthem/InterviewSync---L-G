const test = require('node:test');
const assert = require('node:assert/strict');
const { calculateSkillOverlap } = require('../src/utils/skills');
const { buildRankedSuggestions } = require('../src/services/matchingService');
const { buildFeedbackSummary, generateQuestionsFromProfile } = require('../src/services/aiHooksService');
const { ROOM_STATUS, ROUNDS } = require('../src/constants/domain');

test('calculateSkillOverlap computes exact percentage formula', () => {
  const result = calculateSkillOverlap(
    ['React', 'Node.js', 'MongoDB'],
    ['react', 'node.js', 'mongodb', 'System Design'],
    ['Tailwind CSS']
  );
  assert.equal(result.matchPercentage, 100);
  assert.equal(result.matchedCount, 3);
  assert.equal(result.totalRequired, 3);
  assert.deepEqual(result.missingSkills, []);
});

test('calculateSkillOverlap handles partial matches and missing skills', () => {
  const result = calculateSkillOverlap(
    ['React', 'Node.js', 'MongoDB'],
    ['React', 'Python'],
    ['Docker']
  );
  assert.equal(result.matchPercentage, 33);
  assert.deepEqual(result.matchingSkills, ['React']);
  assert.deepEqual(result.missingSkills, ['Node.js', 'MongoDB']);
});

test('buildRankedSuggestions enforces hard filters and excludes maintenance rooms', () => {
  const candidate = {
    currentRound: ROUNDS.TECH_1,
    primaryTechStack: ['React', 'Node.js', 'MongoDB'],
    secondaryTechStack: ['Express'],
  };

  const interviewers = [
    {
      _id: 'int-1',
      fullName: 'Full Stack Match',
      email: 'fs@example.com',
      floor: 3,
      cabin: '301',
      preferredStacks: ['React', 'Node.js', 'MongoDB'],
      eligibleRounds: [ROUNDS.TECH_1],
      isCurrentlyFree: true,
      emergencyMode: false,
      defaultRoomId: 'room-maint',
    },
    {
      _id: 'int-2',
      fullName: 'Busy Interviewer',
      email: 'busy@example.com',
      floor: 2,
      cabin: '201',
      preferredStacks: ['React', 'Node.js', 'MongoDB'],
      eligibleRounds: [ROUNDS.TECH_1],
      isCurrentlyFree: false,
      emergencyMode: false,
    },
    {
      _id: 'int-3',
      fullName: 'Partial Match',
      email: 'partial@example.com',
      floor: 2,
      cabin: '204',
      preferredStacks: ['React'],
      eligibleRounds: [ROUNDS.TECH_1],
      isCurrentlyFree: true,
      emergencyMode: false,
    },
  ];

  const slotsByInterviewer = new Map([
    ['int-1', [{ _id: 'slot-1', label: 'Morning', startTime: '10:00', endTime: '11:00' }]],
    ['int-2', [{ _id: 'slot-2', label: 'Morning', startTime: '10:00', endTime: '11:00' }]],
    ['int-3', [{ _id: 'slot-3', label: 'Morning', startTime: '10:00', endTime: '11:00' }]],
  ]);

  const rooms = [
    { _id: 'room-maint', name: 'Cabin 305', code: 'F3-305', floor: 3, cabin: '305', status: ROOM_STATUS.MAINTENANCE },
    { _id: 'room-ok', name: 'Cabin 301', code: 'F3-301', floor: 3, cabin: '301', status: ROOM_STATUS.AVAILABLE },
  ];

  const suggestions = buildRankedSuggestions({ candidate, interviewers, slotsByInterviewer, rooms });
  assert.equal(suggestions.length, 2);
  assert.equal(suggestions[0].interviewer.fullName, 'Full Stack Match');
  assert.equal(suggestions[0].matchPercentage, 100);
  assert.equal(suggestions[0].room.code, 'F3-301');
  assert.equal(suggestions[1].matchPercentage, 33);
});

test('AI stub helpers return rule-based structured output', () => {
  const candidate = {
    _id: 'cand-1',
    fullName: 'Test Candidate',
    currentRound: ROUNDS.TECH_1,
    primaryTechStack: ['React', 'Node.js'],
    links: {
      github: 'https://github.com/example/repo',
      portfolio: 'https://example.vercel.app',
    },
  };

  const summary = buildFeedbackSummary(candidate, [
    {
      round: ROUNDS.TECH_1,
      feedback: {
        technicalScore: 4,
        communicationScore: 5,
        problemSolvingScore: 4,
        strengths: 'Strong fundamentals',
        concerns: '',
      },
    },
  ]);

  assert.equal(summary.mode, 'rule-based-stub');
  assert.equal(summary.averageScores.technical, 4);

  const questions = generateQuestionsFromProfile(candidate);
  assert.equal(questions.mode, 'rule-based-stub');
  assert.ok(questions.questions.length >= 3);
});
