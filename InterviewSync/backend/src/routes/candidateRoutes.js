const express = require('express');
const asyncHandler = require('../utils/asyncHandler');
const validate = require('../middleware/validate');
const { requireAuth, requireRole } = require('../middleware/auth');
const validateObjectId = require('../middleware/validateObjectId');
const { ROLES } = require('../constants/domain');
const { updateCandidateProfileSchema } = require('../validators/schemas');
const {
  getCandidateRoutingByUserId,
  updateCandidateProfile,
  listCandidates,
  getCandidateFeedbackHistory,
} = require('../services/candidateService');

const router = express.Router();

router.get(
  '/me/routing',
  requireAuth,
  requireRole(ROLES.CANDIDATE),
  asyncHandler(async (req, res) => {
    const data = await getCandidateRoutingByUserId(req.user._id);
    res.json({ success: true, data });
  })
);

router.put(
  '/me/profile',
  requireAuth,
  requireRole(ROLES.CANDIDATE),
  validate(updateCandidateProfileSchema),
  asyncHandler(async (req, res) => {
    const data = await updateCandidateProfile(req.user._id, req.body);
    res.json({ success: true, data });
  })
);

router.get(
  '/',
  requireAuth,
  requireRole(ROLES.HR),
  asyncHandler(async (req, res) => {
    const data = await listCandidates(req.query);
    res.json({ success: true, data });
  })
);

router.get(
  '/:id/history',
  requireAuth,
  requireRole(ROLES.HR, ROLES.INTERVIEWER),
  validateObjectId('id'),
  asyncHandler(async (req, res) => {
    const data = await getCandidateFeedbackHistory(req.params.id);
    res.json({ success: true, data });
  })
);

module.exports = router;
