const express = require('express');
const asyncHandler = require('../utils/asyncHandler');
const { requireAuth, requireRole } = require('../middleware/auth');
const { ROLES } = require('../constants/domain');
const {
  summarizeCandidateFeedback,
  generateProjectQuestions,
  predictWaitTime,
} = require('../services/aiHooksService');

const router = express.Router();

router.use(requireAuth);

router.get(
  '/feedback-summary/:candidateId',
  requireRole(ROLES.HR, ROLES.INTERVIEWER),
  asyncHandler(async (req, res) => {
    const data = await summarizeCandidateFeedback(req.params.candidateId);
    res.json({ success: true, data });
  })
);

router.get(
  '/project-questions/:candidateId',
  requireRole(ROLES.HR, ROLES.INTERVIEWER),
  asyncHandler(async (req, res) => {
    const data = await generateProjectQuestions(req.params.candidateId);
    res.json({ success: true, data });
  })
);

router.get(
  '/wait-time/:candidateId',
  requireRole(ROLES.CANDIDATE, ROLES.HR),
  asyncHandler(async (req, res) => {
    const data = await predictWaitTime(req.params.candidateId);
    res.json({ success: true, data });
  })
);

module.exports = router;
