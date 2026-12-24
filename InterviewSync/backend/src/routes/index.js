const express = require('express');
const authRoutes = require('./authRoutes');
const adminRoutes = require('./adminRoutes');
const structureRoutes = require('./structureRoutes');
const candidateRoutes = require('./candidateRoutes');
const interviewerRoutes = require('./interviewerRoutes');
const roomRoutes = require('./roomRoutes');
const hrRoutes = require('./hrRoutes');
const lobbyRoutes = require('./lobbyRoutes');
const aiRoutes = require('./aiRoutes');

const router = express.Router();

router.get('/health', (_req, res) => {
  res.json({
    success: true,
    data: {
      service: 'InterviewSync API',
      status: 'ok',
      timestamp: new Date().toISOString(),
    },
  });
});

router.use('/auth', authRoutes);
router.use('/admin', adminRoutes);
router.use('/structures', structureRoutes);
router.use('/candidates', candidateRoutes);
router.use('/interviewers', interviewerRoutes);
router.use('/rooms', roomRoutes);
router.use('/hr', hrRoutes);
router.use('/lobby', lobbyRoutes);
router.use('/ai', aiRoutes);

module.exports = router;
