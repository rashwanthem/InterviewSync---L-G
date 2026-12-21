const express = require('express');
const asyncHandler = require('../utils/asyncHandler');
const { getLiveLobbySnapshot } = require('../services/lobbyService');

const router = express.Router();

// Public read-only live lobby display feed
router.get(
  '/',
  asyncHandler(async (_req, res) => {
    const data = await getLiveLobbySnapshot();
    res.json({ success: true, data });
  })
);

module.exports = router;
