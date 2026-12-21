const bcrypt = require('bcryptjs');
const { connectDatabase, disconnectDatabase } = require('../config/db');
const User = require('../models/User');
const CandidateProfile = require('../models/CandidateProfile');
const InterviewerProfile = require('../models/InterviewerProfile');
const AvailabilitySlot = require('../models/AvailabilitySlot');
const Room = require('../models/Room');
const Interview = require('../models/Interview');
const RoundLog = require('../models/RoundLog');
const {
  ROLES,
  ROUNDS,
  CANDIDATE_STATUS,
  INTERVIEW_STATUS,
  ROOM_STATUS,
  SLOT_STATUS,
  VERDICTS,
} = require('../constants/domain');
const { refreshDuplicateFlags, recomputeQueuePositions } = require('../services/candidateService');

const DEMO_PASSWORD = 'Password@123';

async function clearCollections() {
  await Promise.all([
    RoundLog.deleteMany({}),
    Interview.deleteMany({}),
    AvailabilitySlot.deleteMany({}),
    Room.deleteMany({}),
    CandidateProfile.deleteMany({}),
    InterviewerProfile.deleteMany({}),
    User.deleteMany({}),
  ]);
}

async function seedDatabase({ manageConnection = true } = {}) {
  if (manageConnection) {
    await connectDatabase();
  }
  await clearCollections();

  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);

  // 1. HR Coordinator
  const hrUser = await User.create({
    name: 'Meera Nair',
    email: 'hr@interviewsync.demo',
    passwordHash,
    role: ROLES.HR,
    phone: '+91 98450 10001',
  });

  // 2. Rooms across Floors 2, 3, and 4 (including one in MAINTENANCE)
  const rooms = await Room.insertMany([
    { name: 'Cabin 201', code: 'F2-201', floor: 2, cabin: '201', capacity: 2, status: ROOM_STATUS.AVAILABLE },
    { name: 'Cabin 204', code: 'F2-204', floor: 2, cabin: '204', capacity: 2, status: ROOM_STATUS.AVAILABLE },
    { name: 'Cabin 301', code: 'F3-301', floor: 3, cabin: '301', capacity: 3, status: ROOM_STATUS.AVAILABLE },
    { name: 'Cabin 302', code: 'F3-302', floor: 3, cabin: '302', capacity: 2, status: ROOM_STATUS.OCCUPIED },
    {
      name: 'Cabin 305',
      code: 'F3-305',
      floor: 3,
      cabin: '305',
      capacity: 2,
      status: ROOM_STATUS.MAINTENANCE,
      maintenanceReason: 'Display HDMI and AC maintenance',
    },
    { name: 'Cabin 401', code: 'F4-401', floor: 4, cabin: '401', capacity: 4, status: ROOM_STATUS.AVAILABLE },
    { name: 'Cabin 403', code: 'F4-403', floor: 4, cabin: '403', capacity: 2, status: ROOM_STATUS.OCCUPIED },
  ]);

  const roomByCode = Object.fromEntries(rooms.map((room) => [room.code, room]));

  // 3. Interviewers
  const interviewerSeed = [
    {
      name: 'Arjun Verma',
      email: 'arjun.interviewer@interviewsync.demo',
      floor: 3,
      cabin: '301',
      preferredStacks: ['React', 'Node.js', 'MongoDB', 'Express', 'System Design'],
      eligibleRounds: [ROUNDS.TECH_1, ROUNDS.TECH_2],
      defaultRoomId: roomByCode['F3-301']._id,
      isCurrentlyFree: true,
    },
    {
      name: 'Priya Menon',
      email: 'priya.interviewer@interviewsync.demo',
      floor: 3,
      cabin: '302',
      preferredStacks: ['Python', 'Django', 'PostgreSQL', 'AWS', 'REST API'],
      eligibleRounds: [ROUNDS.TECH_1, ROUNDS.TECH_2],
      defaultRoomId: roomByCode['F3-302']._id,
      isCurrentlyFree: false,
    },
    {
      name: 'Rohan Kulkarni',
      email: 'rohan.interviewer@interviewsync.demo',
      floor: 2,
      cabin: '201',
      preferredStacks: ['Java', 'Spring Boot', 'Microservices', 'SQL', 'Docker'],
      eligibleRounds: [ROUNDS.TECH_1, ROUNDS.TECH_2],
      defaultRoomId: roomByCode['F2-201']._id,
      isCurrentlyFree: true,
    },
    {
      name: 'Ananya Rao',
      email: 'ananya.interviewer@interviewsync.demo',
      floor: 4,
      cabin: '401',
      preferredStacks: ['System Design', 'Culture Fit', 'Communication', 'React', 'Leadership'],
      eligibleRounds: [ROUNDS.TECH_2, ROUNDS.GENERAL_HR],
      defaultRoomId: roomByCode['F4-401']._id,
      isCurrentlyFree: true,
    },
    {
      name: 'Vikram Deshmukh',
      email: 'vikram.interviewer@interviewsync.demo',
      floor: 4,
      cabin: '403',
      preferredStacks: ['React', 'TypeScript', 'Node.js', 'GraphQL'],
      eligibleRounds: [ROUNDS.TECH_1],
      defaultRoomId: roomByCode['F4-403']._id,
      isCurrentlyFree: false,
    },
  ];

  const interviewers = [];
  for (const data of interviewerSeed) {
    const user = await User.create({
      name: data.name,
      email: data.email,
      passwordHash,
      role: ROLES.INTERVIEWER,
    });
    const profile = await InterviewerProfile.create({
      userId: user._id,
      fullName: data.name,
      email: data.email,
      floor: data.floor,
      cabin: data.cabin,
      preferredStacks: data.preferredStacks,
      eligibleRounds: data.eligibleRounds,
      defaultRoomId: data.defaultRoomId,
      isCurrentlyFree: data.isCurrentlyFree,
    });
    interviewers.push(profile);
  }

  // 4. Availability Slots
  const slotDefs = [
    { idx: 0, label: 'Morning Block A', startTime: '10:00', endTime: '11:30', status: SLOT_STATUS.LOCKED_AVAILABLE },
    { idx: 0, label: 'Midday Block B', startTime: '11:45', endTime: '13:00', status: SLOT_STATUS.LOCKED_AVAILABLE },
    { idx: 1, label: 'Morning Block A', startTime: '10:00', endTime: '11:00', status: SLOT_STATUS.BOOKED },
    { idx: 1, label: 'Midday Block B', startTime: '11:30', endTime: '12:30', status: SLOT_STATUS.LOCKED_AVAILABLE },
    { idx: 2, label: 'Morning Block A', startTime: '10:15', endTime: '11:45', status: SLOT_STATUS.LOCKED_AVAILABLE },
    { idx: 2, label: 'Afternoon Block', startTime: '14:00', endTime: '15:30', status: SLOT_STATUS.UNLOCKED },
    { idx: 3, label: 'HR Panel Window 1', startTime: '10:30', endTime: '12:00', status: SLOT_STATUS.LOCKED_AVAILABLE },
    { idx: 3, label: 'HR Panel Window 2', startTime: '13:30', endTime: '15:00', status: SLOT_STATUS.LOCKED_AVAILABLE },
    { idx: 4, label: 'Tech Screening A', startTime: '10:00', endTime: '11:00', status: SLOT_STATUS.BOOKED },
    { idx: 4, label: 'Tech Screening B', startTime: '11:30', endTime: '12:30', status: SLOT_STATUS.LOCKED_AVAILABLE },
  ];

  const createdSlots = [];
  for (const def of slotDefs) {
    const slot = await AvailabilitySlot.create({
      interviewerId: interviewers[def.idx]._id,
      label: def.label,
      startTime: def.startTime,
      endTime: def.endTime,
      status: def.status,
    });
    createdSlots.push(slot);
  }

  // 5. Candidates (including an email alias duplicate example for HR visibility)
  const now = Date.now();
  const candidateSeed = [
    {
      name: 'Karthik Reddy',
      email: 'karthik.candidate@interviewsync.demo',
      phone: '+91 90001 11223',
      primaryTechStack: ['React', 'Node.js', 'MongoDB'],
      secondaryTechStack: ['Express', 'Tailwind CSS'],
      experienceYears: 2.5,
      currentRound: ROUNDS.TECH_1,
      status: CANDIDATE_STATUS.WAITING,
      queueOffsetMin: 28,
      links: {
        linkedin: 'https://linkedin.com/in/karthik-reddy-dev',
        leetcode: 'https://leetcode.com/u/karthik_reddy',
        github: 'https://github.com/karthik-reddy-dev',
        portfolio: 'https://karthik-mern-demo.vercel.app',
      },
    },
    {
      name: 'Sneha Iyer',
      email: 'sneha.iyer@interviewsync.demo',
      phone: '+91 90002 22334',
      primaryTechStack: ['Java', 'Spring Boot', 'SQL'],
      secondaryTechStack: ['Docker', 'Kafka'],
      experienceYears: 3,
      currentRound: ROUNDS.TECH_1,
      status: CANDIDATE_STATUS.WAITING,
      queueOffsetMin: 21,
      links: {
        linkedin: 'https://linkedin.com/in/sneha-iyer-java',
        leetcode: 'https://leetcode.com/u/sneha_iyer',
        github: 'https://github.com/sneha-iyer-dev',
        portfolio: 'https://sneha-spring-demo.onrender.com',
      },
    },
    {
      name: 'Dev Patel',
      email: 'dev.patel@interviewsync.demo',
      phone: '+91 90003 33445',
      primaryTechStack: ['React', 'System Design', 'Leadership'],
      secondaryTechStack: ['Node.js', 'GraphQL'],
      experienceYears: 4,
      currentRound: ROUNDS.GENERAL_HR,
      status: CANDIDATE_STATUS.WAITING,
      queueOffsetMin: 14,
      links: {
        linkedin: 'https://linkedin.com/in/dev-patel-fs',
        leetcode: 'https://leetcode.com/u/dev_patel',
        github: 'https://github.com/dev-patel-fs',
        portfolio: 'https://devpatel.dev',
      },
    },
    {
      // Intentional duplicate email alias & phone to demonstrate HR duplicate warning badge
      name: 'Karthik R.',
      email: 'karthik.candidate+drive@interviewsync.demo',
      phone: '+91 90001 11223',
      primaryTechStack: ['React', 'Node.js', 'Express'],
      secondaryTechStack: ['MongoDB'],
      experienceYears: 2.5,
      currentRound: ROUNDS.TECH_1,
      status: CANDIDATE_STATUS.WAITING,
      queueOffsetMin: 9,
      links: {
        linkedin: 'https://linkedin.com/in/karthik-reddy-dev',
        leetcode: 'https://leetcode.com/u/karthik_reddy',
        github: 'https://github.com/karthik-reddy-dev',
        portfolio: '',
      },
    },
    {
      name: 'Nisha Kapoor',
      email: 'nisha.kapoor@interviewsync.demo',
      phone: '+91 90004 44556',
      primaryTechStack: ['Python', 'Django', 'PostgreSQL'],
      secondaryTechStack: ['AWS', 'Redis'],
      experienceYears: 3.5,
      currentRound: ROUNDS.TECH_2,
      status: CANDIDATE_STATUS.IN_ROUND,
      queueOffsetMin: 40,
      links: {
        linkedin: 'https://linkedin.com/in/nisha-kapoor-py',
        leetcode: 'https://leetcode.com/u/nisha_kapoor',
        github: 'https://github.com/nisha-kapoor-py',
        portfolio: 'https://nisha-api-hub.vercel.app',
      },
    },
    {
      name: 'Siddharth Joshi',
      email: 'siddharth.joshi@interviewsync.demo',
      phone: '+91 90005 55667',
      primaryTechStack: ['React', 'TypeScript', 'Node.js'],
      secondaryTechStack: ['GraphQL', 'Jest'],
      experienceYears: 2,
      currentRound: ROUNDS.TECH_1,
      status: CANDIDATE_STATUS.IN_ROUND,
      queueOffsetMin: 35,
      links: {
        linkedin: 'https://linkedin.com/in/siddharth-joshi',
        leetcode: 'https://leetcode.com/u/sid_joshi',
        github: 'https://github.com/siddharth-joshi-dev',
        portfolio: 'https://sid-ui-lab.netlify.app',
      },
    },
    {
      name: 'Aisha Khan',
      email: 'aisha.khan@interviewsync.demo',
      phone: '+91 90006 66778',
      primaryTechStack: ['React', 'Node.js', 'MongoDB'],
      secondaryTechStack: ['Docker', 'CI/CD'],
      experienceYears: 3,
      currentRound: ROUNDS.TECH_2,
      status: CANDIDATE_STATUS.ON_HOLD,
      queueOffsetMin: 55,
      links: {
        linkedin: 'https://linkedin.com/in/aisha-khan-dev',
        leetcode: 'https://leetcode.com/u/aisha_k',
        github: 'https://github.com/aisha-khan-dev',
        portfolio: 'https://aisha-projects.vercel.app',
      },
    },
    {
      name: 'Raghavendra S.',
      email: 'raghav.s@interviewsync.demo',
      phone: '+91 90007 77889',
      primaryTechStack: ['Python', 'REST API', 'AWS'],
      secondaryTechStack: ['FastAPI', 'PostgreSQL'],
      experienceYears: 4,
      currentRound: ROUNDS.TECH_1,
      status: CANDIDATE_STATUS.DELAYED,
      delayGraceUntil: new Date(now + 8 * 60 * 1000),
      queueOffsetMin: 18,
      links: {
        linkedin: 'https://linkedin.com/in/raghav-s',
        leetcode: '',
        github: 'https://github.com/raghav-s-py',
        portfolio: '',
      },
    },
  ];

  const candidates = [];
  for (const data of candidateSeed) {
    const user = await User.create({
      name: data.name,
      email: data.email,
      passwordHash,
      role: ROLES.CANDIDATE,
      phone: data.phone,
    });
    const profile = await CandidateProfile.create({
      userId: user._id,
      fullName: data.name,
      email: data.email,
      phone: data.phone,
      primaryTechStack: data.primaryTechStack,
      secondaryTechStack: data.secondaryTechStack,
      experienceYears: data.experienceYears,
      currentRound: data.currentRound,
      status: data.status,
      queueEnteredAt: new Date(now - data.queueOffsetMin * 60 * 1000),
      delayGraceUntil: data.delayGraceUntil || null,
      links: data.links,
    });
    candidates.push(profile);
  }

  // 6. Active Interviews
  const active1 = await Interview.create({
    candidateId: candidates[4]._id,
    interviewerId: interviewers[1]._id,
    slotId: createdSlots[2]._id,
    roomId: roomByCode['F3-302']._id,
    round: ROUNDS.TECH_2,
    status: INTERVIEW_STATUS.IN_PROGRESS,
    floor: 3,
    cabin: '302',
    matchScore: 100,
    matchingSkills: ['Python', 'Django', 'PostgreSQL'],
    requiredSkills: ['Python', 'Django', 'PostgreSQL'],
    scheduledAt: new Date(now - 25 * 60 * 1000),
    startedAt: new Date(now - 18 * 60 * 1000),
    approvedBy: hrUser._id,
  });

  const active2 = await Interview.create({
    candidateId: candidates[5]._id,
    interviewerId: interviewers[4]._id,
    slotId: createdSlots[8]._id,
    roomId: roomByCode['F4-403']._id,
    round: ROUNDS.TECH_1,
    status: INTERVIEW_STATUS.SCHEDULED,
    floor: 4,
    cabin: '403',
    matchScore: 100,
    matchingSkills: ['React', 'TypeScript', 'Node.js'],
    requiredSkills: ['React', 'TypeScript', 'Node.js'],
    scheduledAt: new Date(now - 8 * 60 * 1000),
    approvedBy: hrUser._id,
  });

  await Promise.all([
    CandidateProfile.findByIdAndUpdate(candidates[4]._id, {
      $set: {
        assignedInterviewId: active1._id,
        assignedRoomId: roomByCode['F3-302']._id,
        assignedFloor: 3,
        assignedCabin: '302',
      },
    }),
    InterviewerProfile.findByIdAndUpdate(interviewers[1]._id, {
      $set: { activeInterviewId: active1._id },
    }),
    AvailabilitySlot.findByIdAndUpdate(createdSlots[2]._id, {
      $set: { assignedInterviewId: active1._id },
    }),
    Room.findByIdAndUpdate(roomByCode['F3-302']._id, {
      $set: { currentInterviewId: active1._id },
    }),
    CandidateProfile.findByIdAndUpdate(candidates[5]._id, {
      $set: {
        assignedInterviewId: active2._id,
        assignedRoomId: roomByCode['F4-403']._id,
        assignedFloor: 4,
        assignedCabin: '403',
      },
    }),
    InterviewerProfile.findByIdAndUpdate(interviewers[4]._id, {
      $set: { activeInterviewId: active2._id },
    }),
    AvailabilitySlot.findByIdAndUpdate(createdSlots[8]._id, {
      $set: { assignedInterviewId: active2._id },
    }),
    Room.findByIdAndUpdate(roomByCode['F4-403']._id, {
      $set: { currentInterviewId: active2._id },
    }),
  ]);

  // 7. Completed historical rounds & feedback timeline logs
  const pastRoundDev1 = await Interview.create({
    candidateId: candidates[2]._id,
    interviewerId: interviewers[0]._id,
    slotId: createdSlots[1]._id,
    roomId: roomByCode['F3-301']._id,
    round: ROUNDS.TECH_1,
    status: INTERVIEW_STATUS.COMPLETED,
    floor: 3,
    cabin: '301',
    matchScore: 67,
    matchingSkills: ['React', 'System Design'],
    requiredSkills: ['React', 'System Design', 'Leadership'],
    scheduledAt: new Date(now - 130 * 60 * 1000),
    startedAt: new Date(now - 125 * 60 * 1000),
    endedAt: new Date(now - 90 * 60 * 1000),
    approvedBy: hrUser._id,
    feedback: {
      verdict: VERDICTS.PASS,
      technicalScore: 4,
      communicationScore: 5,
      problemSolvingScore: 4,
      strengths: 'Clear React component design and solid state management trade-offs.',
      concerns: 'Could elaborate further on database sharding strategies.',
      comments: 'Strong technical foundation; recommend moving to TECH_2 immediately.',
      submittedAt: new Date(now - 88 * 60 * 1000),
    },
  });

  const pastRoundDev2 = await Interview.create({
    candidateId: candidates[2]._id,
    interviewerId: interviewers[3]._id,
    slotId: createdSlots[7]._id,
    roomId: roomByCode['F4-401']._id,
    round: ROUNDS.TECH_2,
    status: INTERVIEW_STATUS.COMPLETED,
    floor: 4,
    cabin: '401',
    matchScore: 100,
    matchingSkills: ['React', 'System Design', 'Leadership'],
    requiredSkills: ['React', 'System Design', 'Leadership'],
    scheduledAt: new Date(now - 80 * 60 * 1000),
    startedAt: new Date(now - 75 * 60 * 1000),
    endedAt: new Date(now - 40 * 60 * 1000),
    approvedBy: hrUser._id,
    feedback: {
      verdict: VERDICTS.PASS,
      technicalScore: 5,
      communicationScore: 4,
      problemSolvingScore: 5,
      strengths: 'Excellent system design walkthrough with realistic SLAs and caching.',
      concerns: '',
      comments: 'Ready for final GENERAL_HR discussion.',
      submittedAt: new Date(now - 38 * 60 * 1000),
    },
  });

  await RoundLog.insertMany([
    {
      candidateId: candidates[2]._id,
      interviewId: pastRoundDev1._id,
      round: ROUNDS.TECH_1,
      eventType: 'FEEDBACK_SUBMITTED',
      summary: 'Passed TECH_1 (PASS). Auto-queued for TECH_2.',
      verdict: VERDICTS.PASS,
      actorName: 'Arjun Verma',
      actorRole: ROLES.INTERVIEWER,
      createdAt: new Date(now - 88 * 60 * 1000),
    },
    {
      candidateId: candidates[2]._id,
      interviewId: pastRoundDev2._id,
      round: ROUNDS.TECH_2,
      eventType: 'FEEDBACK_SUBMITTED',
      summary: 'Passed TECH_2 (PASS). Auto-queued for GENERAL_HR.',
      verdict: VERDICTS.PASS,
      actorName: 'Ananya Rao',
      actorRole: ROLES.INTERVIEWER,
      createdAt: new Date(now - 38 * 60 * 1000),
    },
    {
      candidateId: candidates[4]._id,
      interviewId: active1._id,
      round: ROUNDS.TECH_2,
      eventType: 'MATCH_APPROVED',
      summary: 'Assigned to Priya Menon in Floor 3, Cabin 302 (100% stack match).',
      actorName: 'Meera Nair',
      actorRole: ROLES.HR,
      createdAt: new Date(now - 25 * 60 * 1000),
    },
    {
      candidateId: candidates[4]._id,
      interviewId: active1._id,
      round: ROUNDS.TECH_2,
      eventType: 'ROUND_STARTED',
      summary: 'TECH_2 started in Floor 3, Cabin 302.',
      actorName: 'Priya Menon',
      actorRole: ROLES.INTERVIEWER,
      createdAt: new Date(now - 18 * 60 * 1000),
    },
    {
      candidateId: candidates[7]._id,
      round: ROUNDS.TECH_1,
      eventType: 'MARKED_DELAYED',
      summary: 'Marked DELAYED (10-min grace window). Room and interviewer slot released.',
      actorName: 'Meera Nair',
      actorRole: ROLES.HR,
      createdAt: new Date(now - 2 * 60 * 1000),
    },
    {
      candidateId: candidates[6]._id,
      round: ROUNDS.TECH_2,
      eventType: 'MOVED_ON_HOLD',
      summary: 'Moved to ON_HOLD for panel review without locking a room or interviewer.',
      actorName: 'Meera Nair',
      actorRole: ROLES.HR,
      createdAt: new Date(now - 12 * 60 * 1000),
    },
  ]);

  await refreshDuplicateFlags();
  await recomputeQueuePositions();

  console.log('\n[seed] InterviewSync sample data seeded successfully!');
  console.log('------------------------------------------------------------');
  console.log(`Demo Password (all accounts): ${DEMO_PASSWORD}`);
  console.log('HR Coordinator : hr@interviewsync.demo');
  console.log('Interviewer    : arjun.interviewer@interviewsync.demo');
  console.log('Candidate      : karthik.candidate@interviewsync.demo');
  console.log('------------------------------------------------------------\n');

  if (manageConnection) {
    await disconnectDatabase();
  }
}

if (require.main === module) {
  seedDatabase({ manageConnection: true }).catch((err) => {
    console.error('[seed] Failed:', err);
    process.exit(1);
  });
}

module.exports = { seedDatabase };
