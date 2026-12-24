const InterviewStructure = require('../models/InterviewStructure');
const { ConflictError, NotFoundError, ValidationError } = require('../utils/errors');

async function getActiveStructure() {
  return InterviewStructure.findOne({ isActive: true })
    .populate('createdBy', 'name email')
    .lean();
}

async function listStructures() {
  return InterviewStructure.find()
    .populate('createdBy', 'name email')
    .sort({ isActive: -1, createdAt: -1 })
    .lean();
}

function normalizeRounds(rounds = []) {
  const sorted = [...rounds].sort((a, b) => a.order - b.order);
  const seenCodes = new Set();

  return sorted.map((round, index) => {
    const code = String(round.code || '').trim().toUpperCase();
    if (seenCodes.has(code)) {
      throw new ValidationError(`Duplicate round code "${code}" in interview structure.`);
    }
    seenCodes.add(code);
    return {
      code,
      name: String(round.name || '').trim(),
      type: round.type,
      order: index + 1,
    };
  });
}

async function createStructure(payload, actor) {
  const normalizedRounds = normalizeRounds(payload.rounds);
  const structure = await InterviewStructure.create({
    name: payload.name,
    description: payload.description || '',
    rounds: normalizedRounds,
    isActive: false,
    isLocked: false,
    createdBy: actor._id,
  });
  return structure.toObject();
}

async function updateStructure(structureId, payload) {
  const structure = await InterviewStructure.findById(structureId);
  if (!structure) {
    throw new NotFoundError('Interview structure not found');
  }
  if (structure.isLocked) {
    throw new ConflictError(
      'Cannot modify a locked/active interview structure. Create a new draft instead.'
    );
  }

  structure.name = payload.name;
  structure.description = payload.description || '';
  structure.rounds = normalizeRounds(payload.rounds);
  await structure.save();
  return structure.toObject();
}

async function activateStructure(structureId) {
  const structure = await InterviewStructure.findById(structureId);
  if (!structure) {
    throw new NotFoundError('Interview structure not found');
  }

  await InterviewStructure.updateMany(
    { _id: { $ne: structure._id }, isActive: true },
    { $set: { isActive: false } }
  );

  structure.isActive = true;
  structure.isLocked = true;
  structure.activatedAt = new Date();
  await structure.save();

  return structure.toObject();
}

function getNextRoundFromStructure(structure, currentRoundCode) {
  if (!structure || !Array.isArray(structure.rounds) || structure.rounds.length === 0) {
    return null;
  }
  const sorted = [...structure.rounds].sort((a, b) => a.order - b.order);
  const idx = sorted.findIndex((r) => r.code === currentRoundCode);
  if (idx === -1 || idx === sorted.length - 1) {
    return null;
  }
  return sorted[idx + 1].code;
}

module.exports = {
  getActiveStructure,
  listStructures,
  createStructure,
  updateStructure,
  activateStructure,
  getNextRoundFromStructure,
};
