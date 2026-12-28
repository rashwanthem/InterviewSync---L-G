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
  ROOM_STATUS,
  SLOT_STATUS,
} = require('../constants/domain');
const { refreshDuplicateFlags, recomputeQueuePositions } = require('../services/candidateService');

const SHARED_PASSWORD = 'Test@1234';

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
        mustChangePassword: false,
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

async function upsertSlot({ interviewerId, startTime, endTime, label }) {
  return AvailabilitySlot.findOneAndUpdate(
    { interviewerId, startTime, endTime },
    {
      $setOnInsert: {
        interviewerId,
        startTime,
        endTime,
        label,
        status: SLOT_STATUS.LOCKED_AVAILABLE,
        lockedAt: new Date(),
      },
    },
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

  // 1. Primary Admin & HR Coordinator
  const adminUser = await upsertUser({
    name: 'admin_1',
    email: 'admin_1@yopmail.com',
    password: SHARED_PASSWORD,
    role: ROLES.ADMIN,
    phone: '+91 98450 00001',
  });
  await upsertUser({
    name: 'hr_1',
    email: 'hr_1@yopmail.com',
    password: SHARED_PASSWORD,
    role: ROLES.HR,
    phone: '+91 98450 10001',
  });

  // 2. Active Default Interview Structure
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

  // 3. All Rooms FREE & AVAILABLE (Cabins + Conference Room)
  const roomDefs = [
    { name: 'Cabin 201', code: 'F2-201', floor: 2, cabin: '201', capacity: 2, roomType: 'CABIN', status: ROOM_STATUS.AVAILABLE },
    { name: 'Cabin 204', code: 'F2-204', floor: 2, cabin: '204', capacity: 2, roomType: 'CABIN', status: ROOM_STATUS.AVAILABLE },
    { name: 'Cabin 301', code: 'F3-301', floor: 3, cabin: '301', capacity: 3, roomType: 'CABIN', status: ROOM_STATUS.AVAILABLE },
    { name: 'Cabin 302', code: 'F3-302', floor: 3, cabin: '302', capacity: 2, roomType: 'CABIN', status: ROOM_STATUS.AVAILABLE },
    { name: 'Cabin 401', code: 'F4-401', floor: 4, cabin: '401', capacity: 4, roomType: 'CABIN', status: ROOM_STATUS.AVAILABLE },
    { name: 'Cabin 403', code: 'F4-403', floor: 4, cabin: '403', capacity: 2, roomType: 'CABIN', status: ROOM_STATUS.AVAILABLE },
    { name: 'Conference Room A', code: 'F4-CONF-A', floor: 4, cabin: 'CONF-A', capacity: 6, roomType: 'CONFERENCE_ROOM', status: ROOM_STATUS.AVAILABLE },
  ];

  const roomByCode = {};
  for (const def of roomDefs) {
    roomByCode[def.code] = await upsertRoom(def);
  }

  // 4. ALL Interviewers FREE & AVAILABLE (4 TECH + 2 HR)
  const interviewerDefs = [
    {
      name: 'interviewer_1',
      email: 'interviewer_1@yopmail.com',
      floor: 3,
      cabin: '301',
      preferredStacks: ['React', 'Node.js', 'MongoDB', 'Express', 'System Design'],
      eligibleRounds: [ROUNDS.TECH_1, ROUNDS.TECH_2],
      roomCode: 'F3-301',
    },
    {
      name: 'interviewer_2',
      email: 'interviewer_2@yopmail.com',
      floor: 3,
      cabin: '302',
      preferredStacks: ['Python', 'Django', 'PostgreSQL', 'AWS', 'REST API'],
      eligibleRounds: [ROUNDS.TECH_1, ROUNDS.TECH_2],
      roomCode: 'F3-302',
    },
    {
      name: 'interviewer_3',
      email: 'interviewer_3@yopmail.com',
      floor: 2,
      cabin: '201',
      preferredStacks: ['Java', 'Spring Boot', 'Microservices', 'SQL', 'Docker'],
      eligibleRounds: [ROUNDS.TECH_1, ROUNDS.TECH_2],
      roomCode: 'F2-201',
    },
    {
      name: 'interviewer_4',
      email: 'interviewer_4@yopmail.com',
      floor: 4,
      cabin: '401',
      preferredStacks: ['Communication', 'Leadership', 'Culture Fit', 'Negotiation'],
      eligibleRounds: [ROUNDS.GENERAL_HR],
      roomCode: 'F4-401',
    },
    {
      name: 'interviewer_5',
      email: 'interviewer_5@yopmail.com',
      floor: 4,
      cabin: '403',
      preferredStacks: ['Communication', 'Team Fit', 'Career Goals', 'Compensation'],
      eligibleRounds: [ROUNDS.GENERAL_HR],
      roomCode: 'F4-403',
    },
    {
      name: 'interviewer_6',
      email: 'interviewer_6@yopmail.com',
      floor: 2,
      cabin: '204',
      preferredStacks: ['React', 'TypeScript', 'Node.js', 'GraphQL'],
      eligibleRounds: [ROUNDS.TECH_1, ROUNDS.TECH_2],
      roomCode: 'F2-204',
    },
  ];

  for (const data of interviewerDefs) {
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
          isCurrentlyFree: true,
          emergencyMode: false,
          emergencyReason: '',
        },
      },
      { upsert: true, new: true }
    );
    await upsertSlot({
      interviewerId: profile._id,
      label: 'Morning Block A',
      startTime: '10:00',
      endTime: '11:30',
    });
  }

  // 5. ALL Candidates WAITING & UNASSIGNED (mix of TECH_1, TECH_2, and GENERAL_HR)
  const now = Date.now();
  const candidateDefs = [
    {
      name: 'candidate_1',
      email: 'candidate_1@yopmail.com',
      phone: '+91 90001 11223',
      primaryTechStack: ['React', 'Node.js', 'MongoDB'],
      secondaryTechStack: ['Express', 'Tailwind CSS'],
      experienceYears: 2.5,
      currentRound: ROUNDS.TECH_1,
      queueOffsetMin: 30,
    },
    {
      name: 'candidate_2',
      email: 'candidate_2@yopmail.com',
      phone: '+91 90002 22334',
      primaryTechStack: ['Java', 'Spring Boot', 'SQL'],
      secondaryTechStack: ['Docker', 'Kafka'],
      experienceYears: 3,
      currentRound: ROUNDS.TECH_1,
      queueOffsetMin: 25,
    },
    {
      name: 'candidate_3',
      email: 'candidate_3@yopmail.com',
      phone: '+91 90003 33445',
      primaryTechStack: ['Python', 'Django', 'PostgreSQL'],
      secondaryTechStack: ['AWS', 'Redis'],
      experienceYears: 3.5,
      currentRound: ROUNDS.TECH_1,
      queueOffsetMin: 20,
    },
    {
      name: 'candidate_4',
      email: 'candidate_4@yopmail.com',
      phone: '+91 90004 44556',
      primaryTechStack: ['React', 'Node.js', 'System Design'],
      secondaryTechStack: ['GraphQL', 'MongoDB'],
      experienceYears: 4,
      currentRound: ROUNDS.TECH_2,
      queueOffsetMin: 16,
    },
    {
      name: 'candidate_5',
      email: 'candidate_5@yopmail.com',
      phone: '+91 90005 55667',
      primaryTechStack: ['Communication', 'Leadership', 'Culture Fit'],
      secondaryTechStack: ['React'],
      experienceYears: 3,
      currentRound: ROUNDS.GENERAL_HR,
      queueOffsetMin: 12,
    },
    {
      name: 'candidate_6',
      email: 'candidate_6@yopmail.com',
      phone: '+91 90006 66778',
      primaryTechStack: ['React', 'TypeScript', 'Node.js'],
      secondaryTechStack: ['GraphQL'],
      experienceYears: 2,
      currentRound: ROUNDS.TECH_1,
      queueOffsetMin: 8,
    },
    {
      name: 'candidate_7',
      email: 'candidate_7@yopmail.com',
      phone: '+91 90007 77889',
      primaryTechStack: ['Communication', 'Team Fit', 'Career Goals'],
      secondaryTechStack: ['Python'],
      experienceYears: 2.5,
      currentRound: ROUNDS.GENERAL_HR,
      queueOffsetMin: 4,
    },
  ];

  for (const data of candidateDefs) {
    const user = await upsertUser({
      name: data.name,
      email: data.email,
      password: SHARED_PASSWORD,
      role: ROLES.CANDIDATE,
      phone: data.phone,
    });
    await CandidateProfile.findOneAndUpdate(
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
          status: CANDIDATE_STATUS.WAITING,
          queueEnteredAt: new Date(now - data.queueOffsetMin * 60 * 1000),
          assignedInterviewId: null,
          assignedRoomId: null,
          assignedFloor: null,
          assignedCabin: '',
          links: {
            linkedin: `https://linkedin.com/in/${data.name}`,
            leetcode: `https://leetcode.com/u/${data.name}`,
            github: `https://github.com/${data.name}`,
            portfolio: `https://${data.name}.vercel.app`,
          },
        },
      },
      { upsert: true, new: true }
    );
  }

  await refreshDuplicateFlags();
  await recomputeQueuePositions();

  console.log('\n[seed] Fresh clean data seeded! Zero assignments — everyone free.');
  console.log('-------------------------------------------------------------------');
  console.log(`Password (ALL)    : ${SHARED_PASSWORD}`);
  console.log('ADMIN             : admin_1@yopmail.com');
  console.log('HR                : hr_1@yopmail.com');
  console.log('TECH INTERVIEWERS : interviewer_1, interviewer_2, interviewer_3, interviewer_6 (@yopmail.com)');
  console.log('HR INTERVIEWERS   : interviewer_4, interviewer_5 (@yopmail.com)');
  console.log('CANDIDATES        : candidate_1..candidate_7@yopmail.com (all WAITING)');
  console.log('ROOMS             : 6 Cabins + Conference Room A (all AVAILABLE)');
  console.log('-------------------------------------------------------------------\n');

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
