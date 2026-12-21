const express = require('express');
const asyncHandler = require('../utils/asyncHandler');
const validate = require('../middleware/validate');
const { requireAuth, requireRole } = require('../middleware/auth');
const { ROLES } = require('../constants/domain');
const { approveMatchSchema, reasonSchema } = require('../validators/schemas');
const { getSmartRecommendations } = require('../services/matchingService');
const {
  approveMatch,
  markNoShow,
  markDelayed,
  moveCandidateToOnHold,
  requeueCandidate,
  listInterviews,
} = require('../services/bookingService');
const { listCandidates } = require('../services/candidateService');
const { listInterviewers } = require('../services/interviewerService');
const { listRooms } = require('../services/roomService');

const router = express.Router();

router.use(requireAuth, requireRole(ROLES.HR));

router.get(
  '/overview',
  asyncHandler(async (_req, res) => {
    const [candidates, interviewers, rooms, interviews] = await Promise.all([
      listCandidates(),
      listInterviewers(),
      listRooms(),
      listInterviews(),
    ]);
    res.json({
      success: true,
      data: {
        candidates,
        interviewers,
        rooms,
        interviews,
      },
    });
  })
);

router.get(
  '/recommendations/:candidateId',
  asyncHandler(async (req, res) => {
    const data = await getSmartRecommendations(req.params.candidateId);
    res.json({ success: true, data });
  })
);

router.post(
  '/matches/approve',
  validate(approveMatchSchema),
  asyncHandler(async (req, res) => {
    const data = await approveMatch({ ...req.body, approvedBy: req.user });
    res.status(201).json({ success: true, data });
  })
);

router.get(
  '/interviews',
  asyncHandler(async (req, res) => {
    const data = await listInterviews(req.query);
    res.json({ success: true, data });
  })
);

router.post(
  '/interviews/:interviewId/no-show',
  validate(reasonSchema),
  asyncHandler(async (req, res) => {
    const data = await markNoShow(req.params.interviewId, req.body.reason, req.user);
    res.json({ success: true, data });
  })
);

router.post(
  '/interviews/:interviewId/delay',
  validate(reasonSchema),
  asyncHandler(async (req, res) => {
    const data = await markDelayed(req.params.interviewId, req.body.reason, req.user);
    res.json({ success: true, data });
  })
);

router.post(
  '/candidates/:candidateId/on-hold',
  validate(reasonSchema),
  asyncHandler(async (req, res) => {
    const data = await moveCandidateToOnHold(req.params.candidateId, req.body.reason, req.user);
    res.json({ success: true, data });
  })
);

router.post(
  '/candidates/:candidateId/requeue',
  asyncHandler(async (req, res) => {
    const data = await requeueCandidate(req.params.candidateId, req.user);
    res.json({ success: true, data });
  })
);

module.exports = router;
