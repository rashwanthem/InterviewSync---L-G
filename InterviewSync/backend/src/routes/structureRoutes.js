const express = require('express');
const asyncHandler = require('../utils/asyncHandler');
const validate = require('../middleware/validate');
const validateObjectId = require('../middleware/validateObjectId');
const { requireAuth, authorizeRoles } = require('../middleware/auth');
const { ROLES } = require('../constants/domain');
const { createStructureSchema } = require('../validators/schemas');
const {
  getActiveStructure,
  listStructures,
  createStructure,
  updateStructure,
  activateStructure,
  deactivateStructure,
} = require('../services/structureService');

const router = express.Router();

router.use(requireAuth);

// All authenticated roles can read the active structure
router.get(
  '/active',
  asyncHandler(async (_req, res) => {
    const data = await getActiveStructure();
    res.json({ success: true, data });
  })
);

// Staff can list all structures
router.get(
  '/',
  authorizeRoles(ROLES.ADMIN, ROLES.HR, ROLES.INTERVIEWER),
  asyncHandler(async (_req, res) => {
    const data = await listStructures();
    res.json({ success: true, data });
  })
);

// Admin-only mutations
router.post(
  '/',
  authorizeRoles(ROLES.ADMIN),
  validate(createStructureSchema),
  asyncHandler(async (req, res) => {
    const data = await createStructure(req.body, req.user);
    res.status(201).json({ success: true, data });
  })
);

router.patch(
  '/:structureId',
  authorizeRoles(ROLES.ADMIN),
  validateObjectId('structureId'),
  validate(createStructureSchema),
  asyncHandler(async (req, res) => {
    const data = await updateStructure(req.params.structureId, req.body);
    res.json({ success: true, data });
  })
);

router.post(
  '/:structureId/activate',
  authorizeRoles(ROLES.ADMIN),
  validateObjectId('structureId'),
  asyncHandler(async (req, res) => {
    const data = await activateStructure(req.params.structureId);
    res.json({ success: true, data });
  })
);

router.post(
  '/:structureId/deactivate',
  authorizeRoles(ROLES.ADMIN),
  validateObjectId('structureId'),
  asyncHandler(async (req, res) => {
    const data = await deactivateStructure(req.params.structureId);
    res.json({ success: true, data });
  })
);

module.exports = router;
