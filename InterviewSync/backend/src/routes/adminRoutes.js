const express = require('express');
const asyncHandler = require('../utils/asyncHandler');
const validate = require('../middleware/validate');
const validateObjectId = require('../middleware/validateObjectId');
const { requireAuth, authorizeRoles } = require('../middleware/auth');
const { ROLES } = require('../constants/domain');
const { adminCreateUserSchema, adminUpdateUserSchema } = require('../validators/schemas');
const {
  listUsers,
  createUserByAdmin,
  updateUserByAdmin,
  deleteUserByAdmin,
  listAuditLogs,
} = require('../services/adminService');

const router = express.Router();

// Strictly ADMIN-only routes
router.use(requireAuth, authorizeRoles(ROLES.ADMIN));

router.get(
  '/users',
  asyncHandler(async (_req, res) => {
    const data = await listUsers();
    res.json({ success: true, data });
  })
);

router.post(
  '/users',
  validate(adminCreateUserSchema),
  asyncHandler(async (req, res) => {
    const data = await createUserByAdmin(req.body, req.user);
    res.status(201).json({ success: true, data });
  })
);

router.patch(
  '/users/:userId',
  validateObjectId('userId'),
  validate(adminUpdateUserSchema),
  asyncHandler(async (req, res) => {
    const data = await updateUserByAdmin(req.params.userId, req.body, req.user);
    res.json({ success: true, data });
  })
);

router.delete(
  '/users/:userId',
  validateObjectId('userId'),
  asyncHandler(async (req, res) => {
    const data = await deleteUserByAdmin(req.params.userId, req.user);
    res.json({ success: true, data });
  })
);

router.get(
  '/audit-logs',
  asyncHandler(async (req, res) => {
    const data = await listAuditLogs(req.query.limit);
    res.json({ success: true, data });
  })
);

module.exports = router;
