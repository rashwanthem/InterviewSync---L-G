const express = require('express');
const asyncHandler = require('../utils/asyncHandler');
const validate = require('../middleware/validate');
const validateObjectId = require('../middleware/validateObjectId');
const { requireAuth, requireRole } = require('../middleware/auth');
const { ROLES } = require('../constants/domain');
const {
  updateInterviewerProfileSchema,
  createSlotSchema,
  toggleSlotSchema,
  emergencySchema,
  submitFeedbackSchema,
  rejectAssignmentSchema,
} = require('../validators/schemas');
const {
  getInterviewerDashboard,
  listInterviewers,
  updateInterviewerProfile,
  createSlot,
  toggleSlotLock,
  setUnavailableForDay,
  triggerEmergencyCancel,
  resolveEmergency,
} = require('../services/interviewerService');
const {
  startInterviewRound,
  submitFeedback,
  acceptAssignment,
  rejectAssignment,
} = require('../services/bookingService');
const InterviewerProfile = require('../models/InterviewerProfile');
const { NotFoundError } = require('../utils/errors');

const router = express.Router();

router.get(
  '/me/dashboard',
  requireAuth,
  requireRole(ROLES.INTERVIEWER),
  asyncHandler(async (req, res) => {
    const data = await getInterviewerDashboard(req.user._id);
    res.json({ success: true, data });
  })
);

router.put(
  '/me/profile',
  requireAuth,
  requireRole(ROLES.INTERVIEWER),
  validate(updateInterviewerProfileSchema),
  asyncHandler(async (req, res) => {
    const data = await updateInterviewerProfile(req.user._id, req.body);
    res.json({ success: true, data });
  })
);

router.post(
  '/me/slots',
  requireAuth,
  requireRole(ROLES.INTERVIEWER),
  validate(createSlotSchema),
  asyncHandler(async (req, res) => {
    const data = await createSlot(req.user._id, req.body);
    res.status(201).json({ success: true, data });
  })
);

router.patch(
  '/me/slots/:slotId',
  requireAuth,
  requireRole(ROLES.INTERVIEWER),
  validateObjectId('slotId'),
  validate(toggleSlotSchema),
  asyncHandler(async (req, res) => {
    const data = await toggleSlotLock(req.user._id, req.params.slotId, req.body.lock);
    res.json({ success: true, data });
  })
);

router.post(
  '/me/unavailable-day',
  requireAuth,
  requireRole(ROLES.INTERVIEWER),
  asyncHandler(async (req, res) => {
    const unavailable = Boolean(req.body?.unavailable);
    const reason = String(req.body?.reason || '').trim();
    const data = await setUnavailableForDay(req.user._id, unavailable, reason);
    res.json({ success: true, data });
  })
);

router.post(
  '/me/emergency',
  requireAuth,
  requireRole(ROLES.INTERVIEWER),
  validate(emergencySchema),
  asyncHandler(async (req, res) => {
    const profile = await InterviewerProfile.findOne({ userId: req.user._id }).lean();
    if (!profile) {
      throw new NotFoundError('Interviewer profile not found');
    }
    const data = await triggerEmergencyCancel(profile._id, req.body.reason, req.user);
    res.json({ success: true, data });
  })
);

router.post(
  '/:interviewerId/emergency',
  requireAuth,
  requireRole(ROLES.HR),
  validateObjectId('interviewerId'),
  validate(emergencySchema),
  asyncHandler(async (req, res) => {
    const data = await triggerEmergencyCancel(req.params.interviewerId, req.body.reason, req.user);
    res.json({ success: true, data });
  })
);

router.post(
  '/:interviewerId/emergency/resolve',
  requireAuth,
  requireRole(ROLES.HR, ROLES.INTERVIEWER),
  validateObjectId('interviewerId'),
  asyncHandler(async (req, res) => {
    const data = await resolveEmergency(req.params.interviewerId);
    res.json({ success: true, data });
  })
);

router.post(
  '/interviews/:interviewId/accept',
  requireAuth,
  requireRole(ROLES.INTERVIEWER),
  validateObjectId('interviewId'),
  asyncHandler(async (req, res) => {
    const data = await acceptAssignment(req.params.interviewId, req.user);
    res.json({ success: true, data });
  })
);

router.post(
  '/interviews/:interviewId/reject',
  requireAuth,
  requireRole(ROLES.INTERVIEWER),
  validateObjectId('interviewId'),
  validate(rejectAssignmentSchema),
  asyncHandler(async (req, res) => {
    const data = await rejectAssignment(req.params.interviewId, req.body.reason, req.user);
    res.json({ success: true, data });
  })
);

router.post(
  '/interviews/:interviewId/start',
  requireAuth,
  requireRole(ROLES.INTERVIEWER, ROLES.HR),
  validateObjectId('interviewId'),
  asyncHandler(async (req, res) => {
    const data = await startInterviewRound(req.params.interviewId, req.user);
    res.json({ success: true, data });
  })
);

router.post(
  '/interviews/:interviewId/feedback',
  requireAuth,
  requireRole(ROLES.INTERVIEWER),
  validateObjectId('interviewId'),
  validate(submitFeedbackSchema),
  asyncHandler(async (req, res) => {
    const data = await submitFeedback(req.params.interviewId, req.body, req.user);
    res.json({ success: true, data });
  })
);

router.get(
  '/',
  requireAuth,
  requireRole(ROLES.HR, ROLES.ADMIN, ROLES.INTERVIEWER),
  asyncHandler(async (_req, res) => {
    const data = await listInterviewers();
    res.json({ success: true, data });
  })
);

module.exports = router;
