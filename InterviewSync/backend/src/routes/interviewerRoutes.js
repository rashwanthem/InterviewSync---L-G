const express = require('express');
const asyncHandler = require('../utils/asyncHandler');
const validate = require('../middleware/validate');
const { requireAuth, requireRole } = require('../middleware/auth');
const { ROLES } = require('../constants/domain');
const {
  updateInterviewerProfileSchema,
  createSlotSchema,
  toggleSlotSchema,
  emergencySchema,
  submitFeedbackSchema,
} = require('../validators/schemas');
const {
  getInterviewerDashboard,
  listInterviewers,
  updateInterviewerProfile,
  createSlot,
  toggleSlotLock,
  triggerEmergencyCancel,
  resolveEmergency,
} = require('../services/interviewerService');
const { startInterviewRound, submitFeedback } = require('../services/bookingService');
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
  validate(toggleSlotSchema),
  asyncHandler(async (req, res) => {
    const data = await toggleSlotLock(req.user._id, req.params.slotId, req.body.lock);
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
  asyncHandler(async (req, res) => {
    const data = await resolveEmergency(req.params.interviewerId);
    res.json({ success: true, data });
  })
);

router.post(
  '/interviews/:interviewId/start',
  requireAuth,
  requireRole(ROLES.INTERVIEWER, ROLES.HR),
  asyncHandler(async (req, res) => {
    const data = await startInterviewRound(req.params.interviewId, req.user);
    res.json({ success: true, data });
  })
);

router.post(
  '/interviews/:interviewId/feedback',
  requireAuth,
  requireRole(ROLES.INTERVIEWER),
  validate(submitFeedbackSchema),
  asyncHandler(async (req, res) => {
    const data = await submitFeedback(req.params.interviewId, req.body, req.user);
    res.json({ success: true, data });
  })
);

router.get(
  '/',
  requireAuth,
  requireRole(ROLES.HR),
  asyncHandler(async (_req, res) => {
    const data = await listInterviewers();
    res.json({ success: true, data });
  })
);

module.exports = router;
