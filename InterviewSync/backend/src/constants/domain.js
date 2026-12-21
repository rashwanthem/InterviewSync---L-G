const ROLES = Object.freeze({
  CANDIDATE: 'CANDIDATE',
  INTERVIEWER: 'INTERVIEWER',
  HR: 'HR',
});

const ROUNDS = Object.freeze({
  TECH_1: 'TECH_1',
  TECH_2: 'TECH_2',
  GENERAL_HR: 'GENERAL_HR',
});

const ROUND_SEQUENCE = Object.freeze([
  ROUNDS.TECH_1,
  ROUNDS.TECH_2,
  ROUNDS.GENERAL_HR,
]);

const ROUND_LABELS = Object.freeze({
  [ROUNDS.TECH_1]: 'Technical Round 1',
  [ROUNDS.TECH_2]: 'Technical Round 2',
  [ROUNDS.GENERAL_HR]: 'General HR Round',
});

const CANDIDATE_STATUS = Object.freeze({
  WAITING: 'WAITING',
  IN_ROUND: 'IN_ROUND',
  PASSED_ROUND: 'PASSED_ROUND',
  ON_HOLD: 'ON_HOLD',
  NO_SHOW: 'NO_SHOW',
  DELAYED: 'DELAYED',
  SELECTED: 'SELECTED',
  REJECTED: 'REJECTED',
});

const INTERVIEW_STATUS = Object.freeze({
  SCHEDULED: 'SCHEDULED',
  IN_PROGRESS: 'IN_PROGRESS',
  COMPLETED: 'COMPLETED',
  NO_SHOW: 'NO_SHOW',
  DELAYED: 'DELAYED',
  CANCELLED_EMERGENCY: 'CANCELLED_EMERGENCY',
  ON_HOLD: 'ON_HOLD',
});

const ROOM_STATUS = Object.freeze({
  AVAILABLE: 'AVAILABLE',
  OCCUPIED: 'OCCUPIED',
  MAINTENANCE: 'MAINTENANCE',
});

const SLOT_STATUS = Object.freeze({
  LOCKED_AVAILABLE: 'LOCKED_AVAILABLE',
  BOOKED: 'BOOKED',
  UNLOCKED: 'UNLOCKED',
  CANCELLED: 'CANCELLED',
});

const VERDICTS = Object.freeze({
  SELECT: 'SELECT',
  PASS: 'PASS',
  HOLD: 'HOLD',
  REJECT: 'REJECT',
});

const DELAY_GRACE_MINUTES = 10;
const AVERAGE_ROUND_MINUTES = 35;

function getNextRound(currentRound) {
  const index = ROUND_SEQUENCE.indexOf(currentRound);
  if (index === -1 || index === ROUND_SEQUENCE.length - 1) {
    return null;
  }
  return ROUND_SEQUENCE[index + 1];
}

module.exports = {
  ROLES,
  ROUNDS,
  ROUND_SEQUENCE,
  ROUND_LABELS,
  CANDIDATE_STATUS,
  INTERVIEW_STATUS,
  ROOM_STATUS,
  SLOT_STATUS,
  VERDICTS,
  DELAY_GRACE_MINUTES,
  AVERAGE_ROUND_MINUTES,
  getNextRound,
};
