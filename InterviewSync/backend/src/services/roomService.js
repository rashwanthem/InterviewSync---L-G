const Room = require('../models/Room');
const InterviewerProfile = require('../models/InterviewerProfile');
const { ROLES, ROOM_STATUS, ROOM_TYPES } = require('../constants/domain');
const { ConflictError, ForbiddenError, NotFoundError } = require('../utils/errors');

async function listRooms() {
  return Room.find()
    .populate('panelMembers', 'fullName email floor cabin')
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
    roomType: payload.roomType || ROOM_TYPES.CABIN,
    status: ROOM_STATUS.AVAILABLE,
  });
  return room.toObject();
}

async function createConferenceRoom(payload, actorUser) {
  const memberIds = new Set(payload.invitedInterviewerIds || []);
  let creatorProfileId = null;

  if (actorUser.role === ROLES.INTERVIEWER) {
    const profile = await InterviewerProfile.findOne({ userId: actorUser._id }).lean();
    if (!profile) {
      throw new NotFoundError('Interviewer profile not found');
    }
    creatorProfileId = profile._id;
    memberIds.add(profile._id.toString());
  }

  const room = await Room.create({
    name: payload.name,
    code: payload.code.toUpperCase(),
    floor: payload.floor,
    cabin: payload.cabin,
    capacity: payload.capacity || 6,
    roomType: ROOM_TYPES.CONFERENCE_ROOM,
    status: ROOM_STATUS.AVAILABLE,
    createdByInterviewerId: creatorProfileId,
    panelMembers: Array.from(memberIds),
  });

  return Room.findById(room._id)
    .populate('panelMembers', 'fullName email floor cabin')
    .lean();
}

async function joinConferenceRoom(roomId, actorUser) {
  const profile = await InterviewerProfile.findOne({ userId: actorUser._id }).lean();
  if (!profile) {
    throw new NotFoundError('Interviewer profile not found');
  }

  const room = await Room.findById(roomId);
  if (!room) {
    throw new NotFoundError('Room not found');
  }
  if (room.roomType !== ROOM_TYPES.CONFERENCE_ROOM) {
    throw new ConflictError('Only conference rooms support multi-interviewer assembly.');
  }

  const alreadyMember = room.panelMembers.some((id) => String(id) === String(profile._id));
  if (!alreadyMember) {
    if (room.panelMembers.length >= room.capacity) {
      throw new ConflictError(`Conference room is at full capacity (${room.capacity}).`);
    }
    room.panelMembers.push(profile._id);
    await room.save();
  }

  return Room.findById(room._id)
    .populate('panelMembers', 'fullName email floor cabin')
    .lean();
}

async function inviteInterviewerToRoom(roomId, interviewerId) {
  const room = await Room.findById(roomId);
  if (!room) {
    throw new NotFoundError('Room not found');
  }
  if (room.roomType !== ROOM_TYPES.CONFERENCE_ROOM) {
    throw new ConflictError('Only conference rooms support inviting multiple interviewers.');
  }

  const invitee = await InterviewerProfile.findById(interviewerId).lean();
  if (!invitee) {
    throw new NotFoundError('Invited interviewer not found');
  }

  const alreadyMember = room.panelMembers.some((id) => String(id) === String(invitee._id));
  if (alreadyMember) {
    throw new ConflictError(`${invitee.fullName} is already part of this conference room.`);
  }

  if (room.panelMembers.length >= room.capacity) {
    throw new ConflictError(`Conference room is at full capacity (${room.capacity}).`);
  }

  room.panelMembers.push(invitee._id);
  await room.save();

  return Room.findById(room._id)
    .populate('panelMembers', 'fullName email floor cabin')
    .lean();
}

async function deleteRoom(roomId, actorUser) {
  const room = await Room.findById(roomId);
  if (!room) {
    throw new NotFoundError('Room not found');
  }

  if (room.status === ROOM_STATUS.OCCUPIED) {
    throw new ConflictError('Cannot delete a room while an interview is currently in progress.');
  }

  if (actorUser.role === ROLES.INTERVIEWER) {
    if (room.roomType !== ROOM_TYPES.CONFERENCE_ROOM) {
      throw new ForbiddenError('Interviewers can only delete conference rooms they belong to.');
    }
    const profile = await InterviewerProfile.findOne({ userId: actorUser._id }).lean();
    if (!profile) {
      throw new NotFoundError('Interviewer profile not found');
    }
    const isMember = room.panelMembers.some((id) => String(id) === String(profile._id));
    if (!isMember) {
      throw new ForbiddenError(
        'Only interviewers who are members of this conference room can delete it.'
      );
    }
  } else if (![ROLES.HR, ROLES.ADMIN].includes(actorUser.role)) {
    throw new ForbiddenError('You do not have permission to delete rooms.');
  }

  await Room.deleteOne({ _id: room._id });
  return { deletedRoomId: roomId, name: room.name, code: room.code };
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
  room.maintenanceReason =
    status === ROOM_STATUS.MAINTENANCE ? maintenanceReason || 'Scheduled maintenance' : '';
  await room.save();

  return room.toObject();
}

module.exports = {
  listRooms,
  createRoom,
  createConferenceRoom,
  joinConferenceRoom,
  inviteInterviewerToRoom,
  deleteRoom,
  updateRoomStatus,
};
