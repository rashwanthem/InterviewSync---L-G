const express = require('express');
const asyncHandler = require('../utils/asyncHandler');
const validate = require('../middleware/validate');
const { requireAuth, requireRole } = require('../middleware/auth');
const { ROLES } = require('../constants/domain');
const { createRoomSchema, roomStatusSchema } = require('../validators/schemas');
const { listRooms, createRoom, updateRoomStatus } = require('../services/roomService');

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
  requireRole(ROLES.HR),
  validate(createRoomSchema),
  asyncHandler(async (req, res) => {
    const data = await createRoom(req.body);
    res.status(201).json({ success: true, data });
  })
);

router.patch(
  '/:roomId/status',
  requireAuth,
  requireRole(ROLES.HR),
  validate(roomStatusSchema),
  asyncHandler(async (req, res) => {
    const data = await updateRoomStatus(req.params.roomId, req.body);
    res.json({ success: true, data });
  })
);

module.exports = router;
