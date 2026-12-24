const express = require('express');
const asyncHandler = require('../utils/asyncHandler');
const { requireAuth, authorizeRoles } = require('../middleware/auth');
const { ROLES } = require('../constants/domain');
const { getLiveLobbySnapshot } = require('../services/lobbyService');

const router = express.Router();

// Restricted to staff roles only — candidates cannot view other candidates' queue or routing data.
router.get(
  '/',
  requireAuth,
  authorizeRoles(ROLES.ADMIN, ROLES.HR, ROLES.INTERVIEWER),
  asyncHandler(async (_req, res) => {
    const data = await getLiveLobbySnapshot();
    res.json({ success: true, data });
  })
);

module.exports = router;
