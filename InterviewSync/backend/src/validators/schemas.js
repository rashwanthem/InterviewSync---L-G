const { z } = require('zod');
const {
  ROLES,
  USER_STATUS,
  ROUNDS,
  ROUND_TYPES,
  RESULT_VISIBILITY,
  VERDICTS,
  ROOM_STATUS,
  ROOM_TYPES,
} = require('../constants/domain');

const optionalUrl = z
  .string()
  .trim()
  .optional()
  .transform((val) => val || '')
  .refine((val) => val === '' || /^https?:\/\/.+/i.test(val), {
    message: 'Links must start with http:// or https://.',
  });

// Public self-registration intentionally omits `role` so callers cannot escalate privileges.
const registerSchema = z.object({
  name: z.string().trim().min(2, 'Full name must be at least 2 characters.').max(100),
  email: z.string().trim().email('Please enter a valid email address.'),
  password: z.string().min(6, 'Password must be at least 6 characters.').max(100),
  phone: z.string().trim().max(25).optional().default(''),
  primaryTechStack: z.array(z.string().trim().min(1)).optional().default([]),
  secondaryTechStack: z.array(z.string().trim().min(1)).optional().default([]),
});

const adminCreateUserSchema = z.object({
  name: z.string().trim().min(2, 'Full name must be at least 2 characters.').max(100),
  email: z.string().trim().email('Please enter a valid email address.'),
  password: z.string().min(6, 'Password must be at least 6 characters.').max(100),
  phone: z.string().trim().max(25).optional().default(''),
  role: z.enum(Object.values(ROLES), { errorMap: () => ({ message: 'Please select a valid role.' }) }),
  status: z.enum(Object.values(USER_STATUS)).optional().default(USER_STATUS.ACTIVE),
  primaryTechStack: z.array(z.string().trim().min(1)).optional().default([]),
  secondaryTechStack: z.array(z.string().trim().min(1)).optional().default([]),
  floor: z.number().int().min(1, 'Floor must be at least 1.').max(50).optional().default(2),
  cabin: z.string().trim().max(30).optional().default('201'),
  preferredStacks: z.array(z.string().trim().min(1)).optional().default([]),
  eligibleRounds: z.array(z.enum(Object.values(ROUNDS))).optional().default([ROUNDS.TECH_1]),
});

const adminUpdateUserSchema = z.object({
  name: z.string().trim().min(2, 'Full name must be at least 2 characters.').max(100).optional(),
  phone: z.string().trim().max(25).optional(),
  role: z.enum(Object.values(ROLES)).optional(),
  status: z.enum(Object.values(USER_STATUS)).optional(),
});

const loginSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address.'),
  password: z.string().min(1, 'Password is required.'),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required.'),
  newPassword: z
    .string()
    .min(8, 'New password must be at least 8 characters.')
    .max(100),
});

const updateCandidateProfileSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name must be at least 2 characters.').max(100).optional(),
  phone: z.string().trim().max(25).optional(),
  primaryTechStack: z
    .array(z.string().trim().min(1))
    .min(1, 'Add at least one primary tech skill.')
    .optional(),
  secondaryTechStack: z.array(z.string().trim().min(1)).optional(),
  experienceYears: z.number().min(0, 'Experience cannot be negative.').max(50).optional(),
  notes: z.string().trim().max(500).optional(),
  links: z
    .object({
      linkedin: optionalUrl,
      leetcode: optionalUrl,
      github: optionalUrl,
      portfolio: optionalUrl,
    })
    .optional(),
});

const updateInterviewerProfileSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name must be at least 2 characters.').max(100).optional(),
  floor: z.number().int().min(1, 'Floor must be at least 1.').max(50).optional(),
  cabin: z.string().trim().min(1, 'Cabin number is required.').max(30).optional(),
  preferredStacks: z
    .array(z.string().trim().min(1))
    .min(1, 'Add at least one preferred tech stack.')
    .optional(),
  eligibleRounds: z
    .array(z.enum(Object.values(ROUNDS)))
    .min(1, 'Select at least one eligible round.')
    .optional(),
  defaultRoomId: z.string().trim().nullable().optional(),
});

const createSlotSchema = z.object({
  label: z.string().trim().min(2, 'Slot label must be at least 2 characters.').max(80),
  startTime: z.string().trim().min(3, 'Start time is required.').max(20),
  endTime: z.string().trim().min(3, 'End time is required.').max(20),
});

const toggleSlotSchema = z.object({
  lock: z.boolean(),
});

const emergencySchema = z.object({
  reason: z
    .string()
    .trim()
    .min(3, 'Please provide a brief emergency reason (at least 3 characters).')
    .max(300)
    .default('Unexpected interviewer unavailability'),
});

const createRoomSchema = z.object({
  name: z.string().trim().min(2, 'Room name must be at least 2 characters.').max(80),
  code: z.string().trim().min(2, 'Room code must be at least 2 characters.').max(20),
  floor: z.number().int().min(1, 'Floor must be at least 1.').max(50),
  cabin: z.string().trim().min(1, 'Cabin number is required.').max(30),
  capacity: z.number().int().min(1, 'Capacity must be at least 1.').max(50).default(2),
  roomType: z.enum(Object.values(ROOM_TYPES)).optional().default(ROOM_TYPES.CABIN),
});

const roomStatusSchema = z.object({
  status: z.enum([ROOM_STATUS.AVAILABLE, ROOM_STATUS.MAINTENANCE]),
  maintenanceReason: z.string().trim().max(300).optional().default(''),
});

const approveMatchSchema = z.object({
  candidateId: z.string().trim().min(1, 'Candidate ID is required.'),
  interviewerId: z.string().trim().min(1, 'Interviewer ID is required.'),
  slotId: z.string().trim().min(1, 'Slot ID is required.'),
  roomId: z.string().trim().min(1, 'Room ID is required.'),
});

const submitFeedbackSchema = z.object({
  verdict: z.enum(Object.values(VERDICTS), {
    errorMap: () => ({ message: 'Please select a valid evaluation verdict.' }),
  }),
  technicalScore: z.number().int().min(1, 'Technical score must be between 1 and 5.').max(5, 'Technical score must be between 1 and 5.'),
  communicationScore: z.number().int().min(1, 'Communication score must be between 1 and 5.').max(5, 'Communication score must be between 1 and 5.'),
  problemSolvingScore: z.number().int().min(1, 'Problem solving score must be between 1 and 5.').max(5, 'Problem solving score must be between 1 and 5.'),
  strengths: z.string().trim().max(600, 'Strengths must be 600 characters or fewer.').optional().default(''),
  concerns: z.string().trim().max(600, 'Concerns must be 600 characters or fewer.').optional().default(''),
  comments: z
    .string()
    .trim()
    .min(5, 'Feedback comments must be at least 5 characters.')
    .max(1500, 'Feedback comments must be 1500 characters or fewer.'),
});

const reasonSchema = z.object({
  reason: z.string().trim().max(300, 'Reason must be 300 characters or fewer.').optional().default(''),
});

const structureRoundSchema = z.object({
  code: z.string().trim().min(2, 'Round code is required.').max(30),
  name: z.string().trim().min(2, 'Round name is required.').max(60),
  type: z.enum(Object.values(ROUND_TYPES)),
  order: z.number().int().min(1),
});

const createStructureSchema = z.object({
  name: z.string().trim().min(2, 'Structure name must be at least 2 characters.').max(100),
  description: z.string().trim().max(300).optional().default(''),
  rounds: z.array(structureRoundSchema).min(1, 'Add at least one interview round.'),
});

const resultVisibilitySchema = z.object({
  visibility: z.enum(Object.values(RESULT_VISIBILITY)),
});

const rejectAssignmentSchema = z.object({
  reason: z.string().trim().min(3, 'Please provide a brief rejection reason (min 3 characters).').max(300),
});

const addPanelMemberSchema = z.object({
  interviewerId: z.string().trim().min(1, 'Interviewer ID is required.'),
});

const queueForInterviewerSchema = z.object({
  candidateId: z.string().trim().min(1, 'Candidate ID is required.'),
  interviewerId: z.string().trim().min(1, 'Interviewer ID is required.'),
});

const createConferenceRoomSchema = z.object({
  name: z.string().trim().min(2, 'Conference room name must be at least 2 characters.').max(80),
  code: z.string().trim().min(2, 'Room code must be at least 2 characters.').max(20),
  floor: z.number().int().min(1, 'Floor must be at least 1.').max(50),
  cabin: z.string().trim().min(1, 'Location / room number is required.').max(30),
  capacity: z.number().int().min(2, 'Conference capacity must be at least 2.').max(50).default(6),
  invitedInterviewerIds: z.array(z.string().trim().min(1)).optional().default([]),
});

module.exports = {
  registerSchema,
  adminCreateUserSchema,
  adminUpdateUserSchema,
  loginSchema,
  changePasswordSchema,
  updateCandidateProfileSchema,
  updateInterviewerProfileSchema,
  createSlotSchema,
  toggleSlotSchema,
  emergencySchema,
  createRoomSchema,
  createConferenceRoomSchema,
  roomStatusSchema,
  approveMatchSchema,
  submitFeedbackSchema,
  reasonSchema,
  createStructureSchema,
  resultVisibilitySchema,
  rejectAssignmentSchema,
  addPanelMemberSchema,
  queueForInterviewerSchema,
};
