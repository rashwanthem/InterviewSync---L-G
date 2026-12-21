const Room = require('../models/Room');
const { ROOM_STATUS } = require('../constants/domain');
const { ConflictError, NotFoundError } = require('../utils/errors');

async function listRooms() {
  return Room.find()
    .populate({
      path: 'currentInterviewId',
      select: 'round status floor cabin candidateId interviewerId startedAt scheduledAt',
      populate: [
        { path: 'candidateId', select: 'fullName email currentRound status' },
        { path: 'interviewerId', select: 'fullName' },
      ],
    })
    .sort({ floor: 1, cabin: 1 })
    .lean();
}

async function createRoom(payload) {
  const room = await Room.create({
    name: payload.name,
    code: payload.code.toUpperCase(),
    floor: payload.floor,
    cabin: payload.cabin,
    capacity: payload.capacity,
    status: ROOM_STATUS.AVAILABLE,
  });
  return room.toObject();
}

async function updateRoomStatus(roomId, { status, maintenanceReason = '' }) {
  const room = await Room.findById(roomId);
  if (!room) {
    throw new NotFoundError('Room not found');
  }

  if (status === ROOM_STATUS.MAINTENANCE && room.status === ROOM_STATUS.OCCUPIED) {
    throw new ConflictError(
      'Cannot switch an occupied room to maintenance until the active round is released.'
    );
  }

  room.status = status;
  room.maintenanceReason = status === ROOM_STATUS.MAINTENANCE ? maintenanceReason || 'Scheduled maintenance' : '';
  await room.save();

  return room.toObject();
}

module.exports = {
  listRooms,
  createRoom,
  updateRoomStatus,
};
