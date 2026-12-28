const express = require('express');
const asyncHandler = require('../utils/asyncHandler');
const validate = require('../middleware/validate');
const { requireAuth } = require('../middleware/auth');
const { registerSchema, loginSchema, changePasswordSchema } = require('../validators/schemas');
const {
  registerUser,
  loginUser,
  getCurrentSession,
  changePassword,
} = require('../services/authService');

const router = express.Router();

router.post(
  '/register',
  validate(registerSchema),
  asyncHandler(async (req, res) => {
    const result = await registerUser(req.body);
    res.status(201).json({ success: true, data: result });
  })
);

router.post(
  '/login',
  validate(loginSchema),
  asyncHandler(async (req, res) => {
    const result = await loginUser(req.body);
    res.json({ success: true, data: result });
  })
);

router.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    const result = await getCurrentSession(req.user._id);
    res.json({ success: true, data: result });
  })
);

router.post(
  '/change-password',
  requireAuth,
  validate(changePasswordSchema),
  asyncHandler(async (req, res) => {
    const result = await changePassword(req.user._id, req.body);
    res.json({ success: true, data: result });
  })
);

module.exports = router;
