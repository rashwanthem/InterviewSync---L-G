const CandidateProfile = require('../models/CandidateProfile');
const InterviewerProfile = require('../models/InterviewerProfile');
const AvailabilitySlot = require('../models/AvailabilitySlot');
const Room = require('../models/Room');
const { ROOM_STATUS, SLOT_STATUS } = require('../constants/domain');
const { NotFoundError } = require('../utils/errors');
const { calculateSkillOverlap } = require('../utils/skills');
const {
  getActiveStructure,
  getRoundTypeFromStructure,
  isInterviewerEligibleForRound,
} = require('./structureService');

/**
 * Pure ranking helper kept separate from DB access for easy unit testing.
 */
function toMinutes(hhmm) {
  const parts = String(hhmm || '').split(':');
  if (parts.length !== 2) return null;
  const h = Number(parts[0]);
  const m = Number(parts[1]);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
  return h * 60 + m;
}

function pickCurrentOrNextSlot(slots) {
  if (!Array.isArray(slots) || slots.length === 0) return null;
  const now = new Date();
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  const sorted = [...slots].sort((a, b) => (toMinutes(a.startTime) ?? 0) - (toMinutes(b.startTime) ?? 0));

  const ongoingNow = sorted.find((s) => {
    const start = toMinutes(s.startTime);
    const end = toMinutes(s.endTime);
    return start !== null && end !== null && start <= nowMinutes && nowMinutes < end;
  });
  if (ongoingNow) return ongoingNow;

  const upcoming = sorted.find((s) => {
    const start = toMinutes(s.startTime);
    return start !== null && start > nowMinutes;
  });
  return upcoming || sorted[0];
}

function buildRankedSuggestions({ candidate, interviewers, slotsByInterviewer, rooms }) {
  const availableRooms = rooms.filter((room) => room.status === ROOM_STATUS.AVAILABLE);
  if (availableRooms.length === 0) {
    return [];
  }

  const assignedRoomIds = new Set();
  const suggestions = [];

  for (const interviewer of interviewers) {
    const eligible =
      interviewer.isCurrentlyFree &&
      !interviewer.emergencyMode &&
      interviewer.eligibleRounds.includes(candidate.currentRound);

    if (!eligible) continue;

    const openSlots = slotsByInterviewer.get(interviewer._id.toString()) || [];
    const chosenSlot = pickCurrentOrNextSlot(openSlots);
    if (!chosenSlot) continue;

    const overlap = calculateSkillOverlap(
      candidate.primaryTechStack,
      interviewer.preferredStacks,
      candidate.secondaryTechStack
    );

    // Prefer the interviewer's default room if available, else same floor, else any free room.
    const defaultRoom = availableRooms.find(
      (room) =>
        interviewer.defaultRoomId &&
        room._id.toString() === interviewer.defaultRoomId.toString()
    );
    const sameFloorRoom = availableRooms.find(
      (room) => room.floor === interviewer.floor && !assignedRoomIds.has(room._id.toString())
    );
    const fallbackRoom = availableRooms.find(
      (room) => !assignedRoomIds.has(room._id.toString())
    );
    const chosenRoom = defaultRoom || sameFloorRoom || fallbackRoom || availableRooms[0];

    if (chosenRoom) {
      assignedRoomIds.add(chosenRoom._id.toString());
    }

    suggestions.push({
      interviewer: {
        id: interviewer._id.toString(),
        fullName: interviewer.fullName,
        email: interviewer.email,
        floor: interviewer.floor,
        cabin: interviewer.cabin,
        preferredStacks: interviewer.preferredStacks,
        eligibleRounds: interviewer.eligibleRounds,
      },
      slot: {
        id: chosenSlot._id.toString(),
        label: chosenSlot.label,
        startTime: chosenSlot.startTime,
        endTime: chosenSlot.endTime,
      },
      room: {
        id: chosenRoom._id.toString(),
        name: chosenRoom.name,
        code: chosenRoom.code,
        floor: chosenRoom.floor,
        cabin: chosenRoom.cabin,
      },
      matchPercentage: overlap.matchPercentage,
      matchingSkills: overlap.matchingSkills,
      missingSkills: overlap.missingSkills,
      secondaryMatches: overlap.secondaryMatches,
      matchedCount: overlap.matchedCount,
      totalRequired: overlap.totalRequired,
      locationLabel: `Floor ${chosenRoom.floor}, Cabin ${chosenRoom.cabin}`,
    });
  }

  suggestions.sort((a, b) => {
    if (b.matchPercentage !== a.matchPercentage) {
      return b.matchPercentage - a.matchPercentage;
    }
    if (b.secondaryMatches.length !== a.secondaryMatches.length) {
      return b.secondaryMatches.length - a.secondaryMatches.length;
    }
    return a.slot.startTime.localeCompare(b.slot.startTime);
  });

  return suggestions;
}

async function getSmartRecommendations(candidateId) {
  const candidate = await CandidateProfile.findById(candidateId).lean();
  if (!candidate) {
    throw new NotFoundError('Candidate not found');
  }

  const [activeStructure, interviewers, openSlots, rooms] = await Promise.all([
    getActiveStructure(),
    InterviewerProfile.find({
      isCurrentlyFree: true,
      emergencyMode: false,
      eligibleRounds: candidate.currentRound,
    }).lean(),
    AvailabilitySlot.find({ status: SLOT_STATUS.UNLOCKED })
      .sort({ startTime: 1 })
      .lean(),
    Room.find({ status: ROOM_STATUS.AVAILABLE }).sort({ floor: 1, cabin: 1 }).lean(),
  ]);

  const requiredRoundType = getRoundTypeFromStructure(activeStructure, candidate.currentRound);
  const typeMatchedInterviewers = interviewers.filter((interviewer) =>
    isInterviewerEligibleForRound(interviewer, candidate.currentRound, requiredRoundType)
  );

  const slotsByInterviewer = new Map();
  for (const slot of openSlots) {
    const key = slot.interviewerId.toString();
    if (!slotsByInterviewer.has(key)) {
      slotsByInterviewer.set(key, []);
    }
    slotsByInterviewer.get(key).push(slot);
  }

  const suggestions = buildRankedSuggestions({
    candidate,
    interviewers: typeMatchedInterviewers,
    slotsByInterviewer,
    rooms,
  });

  return {
    candidate: {
      id: candidate._id.toString(),
      fullName: candidate.fullName,
      currentRound: candidate.currentRound,
      status: candidate.status,
      primaryTechStack: candidate.primaryTechStack,
      secondaryTechStack: candidate.secondaryTechStack,
      isDuplicateFlag: candidate.isDuplicateFlag,
    },
    availableRoomsCount: rooms.length,
    suggestions,
  };
}

module.exports = {
  buildRankedSuggestions,
  getSmartRecommendations,
};
