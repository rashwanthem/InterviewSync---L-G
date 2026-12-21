const { z } = require('zod');
const { ROLES, ROUNDS, VERDICTS, ROOM_STATUS } = require('../constants/domain');

const optionalUrl = z
  .string()
  .trim()
  .optional()
  .transform((val) => val || '')
  .refine((val) => val === '' || /^https?:\/\/.+/i.test(val), {
    message: 'Must be a valid http(s) URL',
  });

const registerSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email(),
  password: z.string().min(6).max(100),
  phone: z.string().trim().max(25).optional().default(''),
  role: z.enum([ROLES.CANDIDATE, ROLES.INTERVIEWER, ROLES.HR]).default(ROLES.CANDIDATE),
  primaryTechStack: z.array(z.string().trim().min(1)).optional().default([]),
  secondaryTechStack: z.array(z.string().trim().min(1)).optional().default([]),
  floor: z.number().int().min(1).max(50).optional(),
  cabin: z.string().trim().max(30).optional(),
  preferredStacks: z.array(z.string().trim().min(1)).optional().default([]),
  eligibleRounds: z.array(z.enum(Object.values(ROUNDS))).optional().default([ROUNDS.TECH_1]),
});

const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});

const updateCandidateProfileSchema = z.object({
  fullName: z.string().trim().min(2).max(100).optional(),
  phone: z.string().trim().max(25).optional(),
  primaryTechStack: z.array(z.string().trim().min(1)).min(1).optional(),
  secondaryTechStack: z.array(z.string().trim().min(1)).optional(),
  experienceYears: z.number().min(0).max(50).optional(),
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
  fullName: z.string().trim().min(2).max(100).optional(),
  floor: z.number().int().min(1).max(50).optional(),
  cabin: z.string().trim().min(1).max(30).optional(),
  preferredStacks: z.array(z.string().trim().min(1)).min(1).optional(),
  eligibleRounds: z.array(z.enum(Object.values(ROUNDS))).min(1).optional(),
  defaultRoomId: z.string().trim().nullable().optional(),
});

const createSlotSchema = z.object({
  label: z.string().trim().min(2).max(80),
  startTime: z.string().trim().min(3).max(20),
  endTime: z.string().trim().min(3).max(20),
});

const toggleSlotSchema = z.object({
  lock: z.boolean(),
});

const emergencySchema = z.object({
  reason: z.string().trim().min(3).max(300).default('Unexpected interviewer unavailability'),
});

const createRoomSchema = z.object({
  name: z.string().trim().min(2).max(80),
  code: z.string().trim().min(2).max(20),
  floor: z.number().int().min(1).max(50),
  cabin: z.string().trim().min(1).max(30),
  capacity: z.number().int().min(1).max(50).default(2),
});

const roomStatusSchema = z.object({
  status: z.enum([ROOM_STATUS.AVAILABLE, ROOM_STATUS.MAINTENANCE]),
  maintenanceReason: z.string().trim().max(300).optional().default(''),
});

const approveMatchSchema = z.object({
  candidateId: z.string().trim().min(1),
  interviewerId: z.string().trim().min(1),
  slotId: z.string().trim().min(1),
  roomId: z.string().trim().min(1),
});

const submitFeedbackSchema = z.object({
  verdict: z.enum(Object.values(VERDICTS)),
  technicalScore: z.number().int().min(1).max(5),
  communicationScore: z.number().int().min(1).max(5),
  problemSolvingScore: z.number().int().min(1).max(5),
  strengths: z.string().trim().max(600).optional().default(''),
  concerns: z.string().trim().max(600).optional().default(''),
  comments: z.string().trim().min(5).max(1500),
});

const reasonSchema = z.object({
  reason: z.string().trim().max(300).optional().default(''),
});

module.exports = {
  registerSchema,
  loginSchema,
  updateCandidateProfileSchema,
  updateInterviewerProfileSchema,
  createSlotSchema,
  toggleSlotSchema,
  emergencySchema,
  createRoomSchema,
  roomStatusSchema,
  approveMatchSchema,
  submitFeedbackSchema,
  reasonSchema,
};
