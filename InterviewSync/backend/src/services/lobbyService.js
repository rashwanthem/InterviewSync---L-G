const Room = require('../models/Room');
const CandidateProfile = require('../models/CandidateProfile');
const Interview = require('../models/Interview');
const InterviewerProfile = require('../models/InterviewerProfile');
const {
  ROOM_STATUS,
  CANDIDATE_STATUS,
  INTERVIEW_STATUS,
  AVERAGE_ROUND_MINUTES,
} = require('../constants/domain');

async function getLiveLobbySnapshot() {
  const [rooms, activeInterviews, waitingQueue, freeInterviewersCount, statusBuckets] =
    await Promise.all([
      Room.find()
        .populate({
          path: 'currentInterviewId',
          select: 'round status floor cabin candidateId interviewerId startedAt scheduledAt',
          populate: [
            { path: 'candidateId', select: 'fullName currentRound status' },
            { path: 'interviewerId', select: 'fullName' },
          ],
        })
        .sort({ floor: 1, cabin: 1 })
        .lean(),
      Interview.find({
        status: { $in: [INTERVIEW_STATUS.SCHEDULED, INTERVIEW_STATUS.IN_PROGRESS] },
      })
        .populate('candidateId', 'fullName currentRound status')
        .populate('interviewerId', 'fullName floor cabin')
        .populate('roomId', 'name code floor cabin status')
        .sort({ floor: 1, cabin: 1 })
        .lean(),
      CandidateProfile.find({ status: CANDIDATE_STATUS.WAITING })
        .select('fullName currentRound status queuePosition queueEnteredAt primaryTechStack')
        .sort({ queuePosition: 1, queueEnteredAt: 1 })
        .limit(12)
        .lean(),
      InterviewerProfile.countDocuments({ isCurrentlyFree: true, emergencyMode: false }),
      CandidateProfile.aggregate([
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]),
    ]);

  const counts = {};
  for (const bucket of statusBuckets) {
    counts[bucket._id] = bucket.count;
  }

  const roomStats = {
    total: rooms.length,
    available: rooms.filter((r) => r.status === ROOM_STATUS.AVAILABLE).length,
    occupied: rooms.filter((r) => r.status === ROOM_STATUS.OCCUPIED).length,
    maintenance: rooms.filter((r) => r.status === ROOM_STATUS.MAINTENANCE).length,
  };

  return {
    generatedAt: new Date().toISOString(),
    stats: {
      activeRounds: activeInterviews.length,
      waitingCount: counts[CANDIDATE_STATUS.WAITING] || 0,
      delayedCount: counts[CANDIDATE_STATUS.DELAYED] || 0,
      onHoldCount: counts[CANDIDATE_STATUS.ON_HOLD] || 0,
      selectedCount: counts[CANDIDATE_STATUS.SELECTED] || 0,
      freeInterviewers: freeInterviewersCount,
      estimatedCycleMinutes: AVERAGE_ROUND_MINUTES,
    },
    roomStats,
    activeInterviews: activeInterviews.map((interview) => ({
      id: interview._id.toString(),
      candidateName: interview.candidateId?.fullName || 'Candidate',
      interviewerName: interview.interviewerId?.fullName || 'Interviewer',
      round: interview.round,
      status: interview.status,
      roomName: interview.roomId?.name || 'Cabin',
      roomCode: interview.roomId?.code || '',
      floor: interview.floor,
      cabin: interview.cabin,
      locationLabel: `Floor ${interview.floor}, Cabin ${interview.cabin}`,
      startedAt: interview.startedAt,
      scheduledAt: interview.scheduledAt,
    })),
    nextUpQueue: waitingQueue.map((candidate, index) => ({
      id: candidate._id.toString(),
      queuePosition: candidate.queuePosition || index + 1,
      fullName: candidate.fullName,
      currentRound: candidate.currentRound,
      primaryTechStack: candidate.primaryTechStack,
      waitingMinutes: Math.max(
        0,
        Math.round((Date.now() - new Date(candidate.queueEnteredAt).getTime()) / 60000)
      ),
    })),
    rooms: rooms.map((room) => ({
      id: room._id.toString(),
      name: room.name,
      code: room.code,
      floor: room.floor,
      cabin: room.cabin,
      status: room.status,
      maintenanceReason: room.maintenanceReason || '',
      currentCandidate: room.currentInterviewId?.candidateId?.fullName || '',
      currentInterviewer: room.currentInterviewId?.interviewerId?.fullName || '',
      currentRound: room.currentInterviewId?.round || '',
    })),
  };
}

module.exports = {
  getLiveLobbySnapshot,
};
