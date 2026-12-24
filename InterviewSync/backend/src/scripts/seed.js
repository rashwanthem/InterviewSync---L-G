const bcrypt = require('bcryptjs');
const { connectDatabase, disconnectDatabase } = require('../config/db');
const User = require('../models/User');
const CandidateProfile = require('../models/CandidateProfile');
const InterviewerProfile = require('../models/InterviewerProfile');
const AvailabilitySlot = require('../models/AvailabilitySlot');
const Room = require('../models/Room');
const Interview = require('../models/Interview');
const InterviewStructure = require('../models/InterviewStructure');
const RoundLog = require('../models/RoundLog');
const {
  ROLES,
  USER_STATUS,
  ROUNDS,
  ROUND_TYPES,
  CANDIDATE_STATUS,
  INTERVIEW_STATUS,
  ROOM_STATUS,
  SLOT_STATUS,
  VERDICTS,
} = require('../constants/domain');
const { refreshDuplicateFlags, recomputeQueuePositions } = require('../services/candidateService');

const SHARED_PASSWORD = 'Test@1234';

const DEMO_USERS = {
  ADMIN: {
    email: 'admin_1@yopmail.com',
    password: SHARED_PASSWORD,
    name: 'admin_1',
    phone: '+91 98450 00001',
  },
  HR: {
    email: 'hr_1@yopmail.com',
    password: SHARED_PASSWORD,
    name: 'hr_1',
    phone: '+91 98450 10001',
  },
  INTERVIEWER: {
    email: 'interviewer_1@yopmail.com',
    password: SHARED_PASSWORD,
    name: 'interviewer_1',
    phone: '+91 98450 20001',
  },
  CANDIDATE: {
    email: 'candidate_1@yopmail.com',
    password: SHARED_PASSWORD,
    name: 'candidate_1',
    phone: '+91 90001 11223',
  },
};

async function clearAllData() {
  await Promise.all([
    RoundLog.deleteMany({}),
    Interview.deleteMany({}),
    InterviewStructure.deleteMany({}),
    AvailabilitySlot.deleteMany({}),
    Room.deleteMany({}),
    CandidateProfile.deleteMany({}),
    InterviewerProfile.deleteMany({}),
    User.deleteMany({}),
  ]);
}

async function upsertUser({ name, email, password, role, phone = '' }) {
  const normalizedEmail = email.toLowerCase();
  const passwordHash = await bcrypt.hash(password, 10);

  return User.findOneAndUpdate(
    { email: normalizedEmail },
    {
      $setOnInsert: { email: normalizedEmail },
      $set: {
        name,
        passwordHash,
        role,
        phone,
        status: USER_STATUS.ACTIVE,
        isActive: true,
      },
    },
    { upsert: true, new: true }
  );
}

async function upsertRoom(data) {
  return Room.findOneAndUpdate(
    { code: data.code },
    { $setOnInsert: data },
    { upsert: true, new: true }
  );
}

async function upsertSlot({ interviewerId, startTime, endTime, label, status }) {
  return AvailabilitySlot.findOneAndUpdate(
    { interviewerId, startTime, endTime },
    { $setOnInsert: { interviewerId, startTime, endTime, label, status, lockedAt: new Date() } },
    { upsert: true, new: true }
  );
}

async function seedDatabase({ manageConnection = true, reset = false } = {}) {
  if (manageConnection) {
    await connectDatabase();
  }

  if (reset) {
    await clearAllData();
    console.log('[seed] Cleared all previous records.');
  }

  // 1. Primary 4 Demo Users
  const adminUser = await upsertUser({ ...DEMO_USERS.ADMIN, role: ROLES.ADMIN });
  const hrUser = await upsertUser({ ...DEMO_USERS.HR, role: ROLES.HR });
  const primaryInterviewerUser = await upsertUser({
    ...DEMO_USERS.INTERVIEWER,
    role: ROLES.INTERVIEWER,
  });
  const primaryCandidateUser = await upsertUser({
    ...DEMO_USERS.CANDIDATE,
    role: ROLES.CANDIDATE,
  });

  // 2. Active default interview structure
  const existingStructure = await InterviewStructure.findOne({ isActive: true });
  if (!existingStructure) {
    await InterviewStructure.create({
      name: 'Standard On-Site Drive',
      description: 'Two technical rounds followed by a general HR round.',
      rounds: [
        { code: ROUNDS.TECH_1, name: 'Technical Round 1', type: ROUND_TYPES.TECH, order: 1 },
        { code: ROUNDS.TECH_2, name: 'Technical Round 2', type: ROUND_TYPES.TECH, order: 2 },
        { code: ROUNDS.GENERAL_HR, name: 'General HR Round', type: ROUND_TYPES.HR, order: 3 },
      ],
      isActive: true,
      isLocked: true,
      createdBy: adminUser._id,
      activatedAt: new Date(),
    });
  }

  // 3. Rooms across Floors 2, 3, and 4 (Cabin + Conference Room + Maintenance)
  const roomDefs = [
    { name: 'Cabin 201', code: 'F2-201', floor: 2, cabin: '201', capacity: 2, roomType: 'CABIN', status: ROOM_STATUS.AVAILABLE },
    { name: 'Cabin 204', code: 'F2-204', floor: 2, cabin: '204', capacity: 2, roomType: 'CABIN', status: ROOM_STATUS.AVAILABLE },
    { name: 'Cabin 301', code: 'F3-301', floor: 3, cabin: '301', capacity: 3, roomType: 'CABIN', status: ROOM_STATUS.AVAILABLE },
    { name: 'Cabin 302', code: 'F3-302', floor: 3, cabin: '302', capacity: 2, roomType: 'CABIN', status: ROOM_STATUS.AVAILABLE },
    {
      name: 'Cabin 305',
      code: 'F3-305',
      floor: 3,
      cabin: '305',
      capacity: 2,
      roomType: 'CABIN',
      status: ROOM_STATUS.MAINTENANCE,
      maintenanceReason: 'Display HDMI and AC maintenance',
    },
    { name: 'Cabin 401', code: 'F4-401', floor: 4, cabin: '401', capacity: 4, roomType: 'CABIN', status: ROOM_STATUS.AVAILABLE },
    { name: 'Cabin 403', code: 'F4-403', floor: 4, cabin: '403', capacity: 2, roomType: 'CABIN', status: ROOM_STATUS.AVAILABLE },
    { name: 'Conference Room A', code: 'F4-CONF-A', floor: 4, cabin: 'CONF-A', capacity: 6, roomType: 'CONFERENCE_ROOM', status: ROOM_STATUS.AVAILABLE },
  ];

  const roomByCode = {};
  for (const def of roomDefs) {
    roomByCode[def.code] = await upsertRoom(def);
  }

  // 4. Interviewers (interviewer_1 ... interviewer_6)
  const interviewerProfiles = [];

  const int1 = await InterviewerProfile.findOneAndUpdate(
    { userId: primaryInterviewerUser._id },
    {
      $setOnInsert: {
        userId: primaryInterviewerUser._id,
        fullName: 'interviewer_1',
        email: DEMO_USERS.INTERVIEWER.email,
        floor: 3,
        cabin: '301',
        preferredStacks: ['React', 'Node.js', 'MongoDB', 'Express', 'System Design'],
        eligibleRounds: [ROUNDS.TECH_1, ROUNDS.TECH_2, ROUNDS.GENERAL_HR],
        defaultRoomId: roomByCode['F3-301']._id,
        isCurrentlyFree: true,
        emergencyMode: false,
      },
    },
    { upsert: true, new: true }
  );
  interviewerProfiles.push(int1);

  const extraInterviewers = [
    {
      name: 'interviewer_2',
      email: 'interviewer_2@yopmail.com',
      floor: 3,
      cabin: '302',
      preferredStacks: ['Python', 'Django', 'PostgreSQL', 'AWS', 'REST API'],
      eligibleRounds: [ROUNDS.TECH_1, ROUNDS.TECH_2],
      roomCode: 'F3-302',
      isCurrentlyFree: true,
      emergencyMode: false,
    },
    {
      name: 'interviewer_3',
      email: 'interviewer_3@yopmail.com',
      floor: 2,
      cabin: '201',
      preferredStacks: ['Java', 'Spring Boot', 'Microservices', 'SQL', 'Docker'],
      eligibleRounds: [ROUNDS.TECH_1, ROUNDS.TECH_2],
      roomCode: 'F2-201',
      isCurrentlyFree: true,
      emergencyMode: false,
    },
    {
      name: 'interviewer_4',
      email: 'interviewer_4@yopmail.com',
      floor: 4,
      cabin: '401',
      preferredStacks: ['System Design', 'Leadership', 'Communication', 'React'],
      eligibleRounds: [ROUNDS.TECH_2, ROUNDS.GENERAL_HR],
      roomCode: 'F4-401',
      isCurrentlyFree: true,
      emergencyMode: false,
    },
    {
      name: 'interviewer_5',
      email: 'interviewer_5@yopmail.com',
      floor: 4,
      cabin: '403',
      preferredStacks: ['React', 'TypeScript', 'Node.js', 'GraphQL'],
      eligibleRounds: [ROUNDS.TECH_1, ROUNDS.TECH_2],
      roomCode: 'F4-403',
      isCurrentlyFree: true,
      emergencyMode: false,
    },
    {
      name: 'interviewer_6',
      email: 'interviewer_6@yopmail.com',
      floor: 2,
      cabin: '204',
      preferredStacks: ['Angular', 'Node.js', 'MongoDB'],
      eligibleRounds: [ROUNDS.TECH_1],
      roomCode: 'F2-204',
      isCurrentlyFree: true,
      emergencyMode: true,
      emergencyReason: 'Urgent production incident on payment service',
    },
  ];

  for (const data of extraInterviewers) {
    const user = await upsertUser({
      name: data.name,
      email: data.email,
      password: SHARED_PASSWORD,
      role: ROLES.INTERVIEWER,
    });
    const profile = await InterviewerProfile.findOneAndUpdate(
      { userId: user._id },
      {
        $setOnInsert: {
          userId: user._id,
          fullName: data.name,
          email: data.email,
          floor: data.floor,
          cabin: data.cabin,
          preferredStacks: data.preferredStacks,
          eligibleRounds: data.eligibleRounds,
          defaultRoomId: roomByCode[data.roomCode]._id,
          isCurrentlyFree: data.isCurrentlyFree,
          emergencyMode: data.emergencyMode,
          emergencyReason: data.emergencyReason || '',
        },
      },
      { upsert: true, new: true }
    );
    interviewerProfiles.push(profile);
  }

  // 5. Availability Slots
  await upsertSlot({
    interviewerId: interviewerProfiles[0]._id,
    label: 'Morning Block A',
    startTime: '10:00',
    endTime: '11:30',
    status: SLOT_STATUS.LOCKED_AVAILABLE,
  });
  await upsertSlot({
    interviewerId: interviewerProfiles[1]._id,
    label: 'Morning Block A',
    startTime: '10:00',
    endTime: '11:30',
    status: SLOT_STATUS.LOCKED_AVAILABLE,
  });
  await upsertSlot({
    interviewerId: interviewerProfiles[2]._id,
    label: 'Morning Block A',
    startTime: '10:15',
    endTime: '11:45',
    status: SLOT_STATUS.LOCKED_AVAILABLE,
  });
  await upsertSlot({
    interviewerId: interviewerProfiles[3]._id,
    label: 'HR Panel Window',
    startTime: '10:30',
    endTime: '12:00',
    status: SLOT_STATUS.LOCKED_AVAILABLE,
  });
  const int5Slot = await upsertSlot({
    interviewerId: interviewerProfiles[4]._id,
    label: 'Tech Screening A',
    startTime: '10:00',
    endTime: '11:00',
    status: SLOT_STATUS.LOCKED_AVAILABLE,
  });

  // 6. Candidates (candidate_1 ... candidate_7)
  const now = Date.now();
  await CandidateProfile.findOneAndUpdate(
    { userId: primaryCandidateUser._id },
    {
      $setOnInsert: {
        userId: primaryCandidateUser._id,
        fullName: 'candidate_1',
        email: DEMO_USERS.CANDIDATE.email,
        phone: DEMO_USERS.CANDIDATE.phone,
        primaryTechStack: ['React', 'Node.js', 'MongoDB'],
        secondaryTechStack: ['Express', 'Tailwind CSS'],
        experienceYears: 2.5,
        currentRound: ROUNDS.TECH_1,
        status: CANDIDATE_STATUS.WAITING,
        queueEnteredAt: new Date(now - 28 * 60 * 1000),
        links: {
          linkedin: 'https://linkedin.com/in/candidate-1',
          leetcode: 'https://leetcode.com/u/candidate_1',
          github: 'https://github.com/candidate-1',
          portfolio: 'https://candidate-1.vercel.app',
        },
      },
    },
    { upsert: true, new: true }
  );

  const extraCandidates = [
    {
      name: 'candidate_2',
      email: 'candidate_2@yopmail.com',
      phone: '+91 90002 22334',
      primaryTechStack: ['Java', 'Spring Boot', 'SQL'],
      secondaryTechStack: ['Docker', 'Kafka'],
      experienceYears: 3,
      currentRound: ROUNDS.TECH_1,
      status: CANDIDATE_STATUS.WAITING,
      queueOffsetMin: 21,
      links: {
        linkedin: 'https://linkedin.com/in/candidate-2',
        leetcode: 'https://leetcode.com/u/candidate_2',
        github: 'https://github.com/candidate-2',
        portfolio: 'https://candidate-2.onrender.com',
      },
    },
    {
      name: 'candidate_3',
      email: 'candidate_3@yopmail.com',
      phone: '+91 90004 44556',
      primaryTechStack: ['Python', 'Django', 'PostgreSQL'],
      secondaryTechStack: ['AWS', 'Redis'],
      experienceYears: 3.5,
      currentRound: ROUNDS.TECH_1,
      status: CANDIDATE_STATUS.WAITING,
      queueOffsetMin: 18,
      links: {
        linkedin: 'https://linkedin.com/in/candidate-3',
        leetcode: 'https://leetcode.com/u/candidate_3',
        github: 'https://github.com/candidate-3',
        portfolio: 'https://candidate-3.vercel.app',
      },
    },
    {
      name: 'candidate_4',
      email: 'candidate_4@yopmail.com',
      phone: '+91 90003 33445',
      primaryTechStack: ['React', 'System Design', 'Leadership'],
      secondaryTechStack: ['Node.js', 'GraphQL'],
      experienceYears: 4,
      currentRound: ROUNDS.GENERAL_HR,
      status: CANDIDATE_STATUS.WAITING,
      queueOffsetMin: 14,
      links: {
        linkedin: 'https://linkedin.com/in/candidate-4',
        leetcode: 'https://leetcode.com/u/candidate_4',
        github: 'https://github.com/candidate-4',
        portfolio: 'https://candidate-4.dev',
      },
    },
    {
      // Intentional duplicate phone & GitHub with candidate_1 for duplicate flag testing
      name: 'candidate_5',
      email: 'candidate_5@yopmail.com',
      phone: '+91 90001 11223',
      primaryTechStack: ['React', 'Node.js', 'Express'],
      secondaryTechStack: ['MongoDB'],
      experienceYears: 2.5,
      currentRound: ROUNDS.TECH_1,
      status: CANDIDATE_STATUS.WAITING,
      queueOffsetMin: 9,
      links: {
        linkedin: 'https://linkedin.com/in/candidate-1',
        leetcode: 'https://leetcode.com/u/candidate_1',
        github: 'https://github.com/candidate-1',
        portfolio: '',
      },
    },
    {
      name: 'candidate_6',
      email: 'candidate_6@yopmail.com',
      phone: '+91 90005 55667',
      primaryTechStack: ['React', 'TypeScript', 'Node.js'],
      secondaryTechStack: ['GraphQL'],
      experienceYears: 2,
      currentRound: ROUNDS.TECH_1,
      status: CANDIDATE_STATUS.WAITING,
      queueOffsetMin: 35,
      links: {
        linkedin: 'https://linkedin.com/in/candidate-6',
        leetcode: 'https://leetcode.com/u/candidate_6',
        github: 'https://github.com/candidate-6',
        portfolio: 'https://candidate-6.netlify.app',
      },
    },
    {
      name: 'candidate_7',
      email: 'candidate_7@yopmail.com',
      phone: '+91 90006 66778',
      primaryTechStack: ['React', 'Node.js', 'MongoDB'],
      secondaryTechStack: ['Docker'],
      experienceYears: 3,
      currentRound: ROUNDS.TECH_2,
      status: CANDIDATE_STATUS.ON_HOLD,
      queueOffsetMin: 45,
      links: {
        linkedin: 'https://linkedin.com/in/candidate-7',
        leetcode: 'https://leetcode.com/u/candidate_7',
        github: 'https://github.com/candidate-7',
        portfolio: 'https://candidate-7.vercel.app',
      },
    },
  ];

  const candidateByEmail = {};
  for (const data of extraCandidates) {
    const user = await upsertUser({
      name: data.name,
      email: data.email,
      password: SHARED_PASSWORD,
      role: ROLES.CANDIDATE,
      phone: data.phone,
    });
    const profile = await CandidateProfile.findOneAndUpdate(
      { userId: user._id },
      {
        $setOnInsert: {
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
          links: data.links,
        },
      },
      { upsert: true, new: true }
    );
    candidateByEmail[data.email] = profile;
  }

  // 7. Create 1 ONGOING interview (interviewer_5 <-> candidate_6)
  const cand6 = candidateByEmail['candidate_6@yopmail.com'];
  const existingOngoing = await Interview.countDocuments({
    interviewerId: interviewerProfiles[4]._id,
    status: { $in: [INTERVIEW_STATUS.SCHEDULED, INTERVIEW_STATUS.IN_PROGRESS] },
  });

  if (existingOngoing === 0) {
    const ongoing = await Interview.create({
      candidateId: cand6._id,
      interviewerId: interviewerProfiles[4]._id,
      slotId: int5Slot._id,
      roomId: roomByCode['F4-403']._id,
      round: ROUNDS.TECH_1,
      status: INTERVIEW_STATUS.IN_PROGRESS,
      floor: 4,
      cabin: '403',
      matchScore: 100,
      matchingSkills: ['React', 'TypeScript', 'Node.js'],
      requiredSkills: ['React', 'TypeScript', 'Node.js'],
      scheduledAt: new Date(now - 20 * 60 * 1000),
      startedAt: new Date(now - 14 * 60 * 1000),
      approvedBy: hrUser._id,
    });

    await Promise.all([
      CandidateProfile.findByIdAndUpdate(cand6._id, {
        $set: {
          status: CANDIDATE_STATUS.IN_ROUND,
          assignedInterviewId: ongoing._id,
          assignedRoomId: roomByCode['F4-403']._id,
          assignedFloor: 4,
          assignedCabin: '403',
        },
      }),
      InterviewerProfile.findByIdAndUpdate(interviewerProfiles[4]._id, {
        $set: { isCurrentlyFree: false, activeInterviewId: ongoing._id },
      }),
      AvailabilitySlot.findByIdAndUpdate(int5Slot._id, {
        $set: { status: SLOT_STATUS.BOOKED, assignedInterviewId: ongoing._id },
      }),
      Room.findByIdAndUpdate(roomByCode['F4-403']._id, {
        $set: { status: ROOM_STATUS.OCCUPIED, currentInterviewId: ongoing._id },
      }),
      RoundLog.create({
        candidateId: cand6._id,
        interviewId: ongoing._id,
        round: ROUNDS.TECH_1,
        eventType: 'ROUND_STARTED',
        summary: 'TECH_1 in progress with interviewer_5 in Floor 4, Cabin 403.',
        actorName: hrUser.name,
        actorRole: ROLES.HR,
      }),
    ]);
  }

  // 8. Completed round history for candidate_4
  const cand4 = candidateByEmail['candidate_4@yopmail.com'];
  const existingHistory = await RoundLog.countDocuments({
    candidateId: cand4._id,
    eventType: 'FEEDBACK_SUBMITTED',
  });
  if (existingHistory === 0) {
    await RoundLog.insertMany([
      {
        candidateId: cand4._id,
        round: ROUNDS.TECH_1,
        eventType: 'FEEDBACK_SUBMITTED',
        summary: 'Passed TECH_1 (PASS). Auto-queued for TECH_2.',
        verdict: VERDICTS.PASS,
        actorName: 'interviewer_1',
        actorRole: ROLES.INTERVIEWER,
        createdAt: new Date(now - 90 * 60 * 1000),
      },
      {
        candidateId: cand4._id,
        round: ROUNDS.TECH_2,
        eventType: 'FEEDBACK_SUBMITTED',
        summary: 'Passed TECH_2 (PASS). Auto-queued for GENERAL_HR.',
        verdict: VERDICTS.PASS,
        actorName: 'interviewer_4',
        actorRole: ROLES.INTERVIEWER,
        createdAt: new Date(now - 40 * 60 * 1000),
      },
    ]);
  }

  await refreshDuplicateFlags();
  await recomputeQueuePositions();

  console.log('\n[seed] Demo data seeded with numbered accounts!');
  console.log('------------------------------------------------------------');
  console.log(`Password (ALL) : ${SHARED_PASSWORD}`);
  console.log('ADMIN          : admin_1@yopmail.com');
  console.log('HR             : hr_1@yopmail.com');
  console.log('INTERVIEWERS   : interviewer_1..interviewer_6@yopmail.com');
  console.log('CANDIDATES     : candidate_1..candidate_7@yopmail.com');
  console.log('------------------------------------------------------------\n');

  if (manageConnection) {
    await disconnectDatabase();
  }
}

if (require.main === module) {
  const shouldReset = process.argv.includes('--reset');
  seedDatabase({ manageConnection: true, reset: shouldReset }).catch((err) => {
    console.error('[seed] Failed:', err);
    process.exit(1);
  });
}

module.exports = { seedDatabase };
