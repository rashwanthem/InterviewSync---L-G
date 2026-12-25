const express = require('express');
const asyncHandler = require('../utils/asyncHandler');
const validate = require('../middleware/validate');
const validateObjectId = require('../middleware/validateObjectId');
const { requireAuth, requireRole } = require('../middleware/auth');
const { ROLES } = require('../constants/domain');
const {
  approveMatchSchema,
  reasonSchema,
  resultVisibilitySchema,
  addPanelMemberSchema,
  queueForInterviewerSchema,
} = require('../validators/schemas');
const CandidateProfile = require('../models/CandidateProfile');
const Interview = require('../models/Interview');
const RoundLog = require('../models/RoundLog');
const { RESULT_VISIBILITY, INTERVIEW_STATUS } = require('../constants/domain');
const { NotFoundError, ConflictError } = require('../utils/errors');
const { getSmartRecommendations } = require('../services/matchingService');
const {
  approveMatch,
  markNoShow,
  markDelayed,
  moveCandidateToOnHold,
  requeueCandidate,
  listInterviews,
  addPanelMember,
  removePanelMember,
  queueCandidateForInterviewer,
  unqueueCandidateFromInterviewer,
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
  validateObjectId('candidateId'),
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
  validateObjectId('interviewId'),
  validate(reasonSchema),
  asyncHandler(async (req, res) => {
    const data = await markNoShow(req.params.interviewId, req.body.reason, req.user);
    res.json({ success: true, data });
  })
);

router.post(
  '/interviews/:interviewId/delay',
  validateObjectId('interviewId'),
  validate(reasonSchema),
  asyncHandler(async (req, res) => {
    const data = await markDelayed(req.params.interviewId, req.body.reason, req.user);
    res.json({ success: true, data });
  })
);

router.post(
  '/candidates/:candidateId/on-hold',
  validateObjectId('candidateId'),
  validate(reasonSchema),
  asyncHandler(async (req, res) => {
    const data = await moveCandidateToOnHold(req.params.candidateId, req.body.reason, req.user);
    res.json({ success: true, data });
  })
);

router.post(
  '/candidates/:candidateId/requeue',
  validateObjectId('candidateId'),
  asyncHandler(async (req, res) => {
    const data = await requeueCandidate(req.params.candidateId, req.user);
    res.json({ success: true, data });
  })
);

router.post(
  '/interviews/queue',
  validate(queueForInterviewerSchema),
  asyncHandler(async (req, res) => {
    const data = await queueCandidateForInterviewer({
      ...req.body,
      approvedBy: req.user,
    });
    res.status(201).json({ success: true, data });
  })
);

router.delete(
  '/interviews/queue/:interviewId',
  validateObjectId('interviewId'),
  asyncHandler(async (req, res) => {
    const data = await unqueueCandidateFromInterviewer(req.params.interviewId, req.user);
    res.json({ success: true, data });
  })
);

router.post(
  '/interviews/:interviewId/panel',
  validateObjectId('interviewId'),
  validate(addPanelMemberSchema),
  asyncHandler(async (req, res) => {
    const data = await addPanelMember(req.params.interviewId, req.body.interviewerId, req.user);
    res.json({ success: true, data });
  })
);

router.delete(
  '/interviews/:interviewId/panel/:interviewerId',
  validateObjectId('interviewId', 'interviewerId'),
  asyncHandler(async (req, res) => {
    const data = await removePanelMember(
      req.params.interviewId,
      req.params.interviewerId,
      req.user
    );
    res.json({ success: true, data });
  })
);

router.patch(
  '/candidates/:candidateId/result-visibility',
  validateObjectId('candidateId'),
  validate(resultVisibilitySchema),
  asyncHandler(async (req, res) => {
    const { visibility } = req.body;

    if (visibility === RESULT_VISIBILITY.RELEASED) {
      const hasSubmittedFeedback = await Interview.exists({
        candidateId: req.params.candidateId,
        status: INTERVIEW_STATUS.COMPLETED,
        feedback: { $ne: null },
      });
      if (!hasSubmittedFeedback) {
        throw new ConflictError(
          'Cannot release result until an interviewer has completed the round and submitted feedback.'
        );
      }
    }

    const candidate = await CandidateProfile.findByIdAndUpdate(
      req.params.candidateId,
      {
        $set: {
          resultVisibility: visibility,
          resultReleasedAt: visibility === RESULT_VISIBILITY.RELEASED ? new Date() : null,
          resultReleasedBy: visibility === RESULT_VISIBILITY.RELEASED ? req.user._id : null,
        },
      },
      { new: true }
    ).lean();

    if (!candidate) {
      throw new NotFoundError('Candidate not found');
    }

    await RoundLog.create({
      candidateId: candidate._id,
      round: candidate.currentRound,
      eventType: 'RESULT_VISIBILITY_CHANGED',
      summary: `Result visibility set to ${visibility} by ${req.user.name}.`,
      actorName: req.user.name,
      actorRole: req.user.role,
    });

    res.json({ success: true, data: candidate });
  })
);

module.exports = router;
