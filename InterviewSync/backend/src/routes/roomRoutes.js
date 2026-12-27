const express = require('express');
const asyncHandler = require('../utils/asyncHandler');
const validate = require('../middleware/validate');
const validateObjectId = require('../middleware/validateObjectId');
const { requireAuth, authorizeRoles } = require('../middleware/auth');
const { ROLES } = require('../constants/domain');
const {
  createRoomSchema,
  createConferenceRoomSchema,
  addPanelMemberSchema,
  roomStatusSchema,
} = require('../validators/schemas');
const {
  listRooms,
  createRoom,
  createConferenceRoom,
  joinConferenceRoom,
  leaveConferenceRoom,
  acceptRoomInvite,
  rejectRoomInvite,
  removeRoomMember,
  inviteInterviewerToRoom,
  deleteRoom,
  updateRoomStatus,
} = require('../services/roomService');

const router = express.Router();

router.get(
  '/',
  requireAuth,
  asyncHandler(async (_req, res) => {
    const data = await listRooms();
    res.json({ success: true, data });
  })
);

router.post(
  '/',
  requireAuth,
  authorizeRoles(ROLES.HR, ROLES.ADMIN),
  validate(createRoomSchema),
  asyncHandler(async (req, res) => {
    const data = await createRoom(req.body);
    res.status(201).json({ success: true, data });
  })
);

router.post(
  '/conference',
  requireAuth,
  authorizeRoles(ROLES.INTERVIEWER, ROLES.HR, ROLES.ADMIN),
  validate(createConferenceRoomSchema),
  asyncHandler(async (req, res) => {
    const data = await createConferenceRoom(req.body, req.user);
    res.status(201).json({ success: true, data });
  })
);

router.post(
  '/:roomId/join',
  requireAuth,
  authorizeRoles(ROLES.INTERVIEWER),
  validateObjectId('roomId'),
  asyncHandler(async (req, res) => {
    const data = await joinConferenceRoom(req.params.roomId, req.user);
    res.json({ success: true, data });
  })
);

router.post(
  '/:roomId/leave',
  requireAuth,
  authorizeRoles(ROLES.INTERVIEWER),
  validateObjectId('roomId'),
  asyncHandler(async (req, res) => {
    const data = await leaveConferenceRoom(req.params.roomId, req.user);
    res.json({ success: true, data });
  })
);

router.post(
  '/:roomId/accept',
  requireAuth,
  authorizeRoles(ROLES.INTERVIEWER),
  validateObjectId('roomId'),
  asyncHandler(async (req, res) => {
    const data = await acceptRoomInvite(req.params.roomId, req.user);
    res.json({ success: true, data });
  })
);

router.post(
  '/:roomId/reject',
  requireAuth,
  authorizeRoles(ROLES.INTERVIEWER),
  validateObjectId('roomId'),
  asyncHandler(async (req, res) => {
    const data = await rejectRoomInvite(req.params.roomId, req.user);
    res.json({ success: true, data });
  })
);

router.post(
  '/:roomId/members',
  requireAuth,
  authorizeRoles(ROLES.INTERVIEWER, ROLES.HR, ROLES.ADMIN),
  validateObjectId('roomId'),
  validate(addPanelMemberSchema),
  asyncHandler(async (req, res) => {
    const data = await inviteInterviewerToRoom(req.params.roomId, req.body.interviewerId, req.user);
    res.json({ success: true, data });
  })
);

router.delete(
  '/:roomId/members/:interviewerId',
  requireAuth,
  authorizeRoles(ROLES.INTERVIEWER, ROLES.HR, ROLES.ADMIN),
  validateObjectId('roomId', 'interviewerId'),
  asyncHandler(async (req, res) => {
    const data = await removeRoomMember(req.params.roomId, req.params.interviewerId, req.user);
    res.json({ success: true, data });
  })
);

router.delete(
  '/:roomId',
  requireAuth,
  authorizeRoles(ROLES.INTERVIEWER, ROLES.HR, ROLES.ADMIN),
  validateObjectId('roomId'),
  asyncHandler(async (req, res) => {
    const data = await deleteRoom(req.params.roomId, req.user);
    res.json({ success: true, data });
  })
);

router.patch(
  '/:roomId/status',
  requireAuth,
  authorizeRoles(ROLES.HR, ROLES.ADMIN),
  validateObjectId('roomId'),
  validate(roomStatusSchema),
  asyncHandler(async (req, res) => {
    const data = await updateRoomStatus(req.params.roomId, req.body);
    res.json({ success: true, data });
  })
);

module.exports = router;
