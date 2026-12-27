const Room = require('../models/Room');
const InterviewerProfile = require('../models/InterviewerProfile');
const AvailabilitySlot = require('../models/AvailabilitySlot');
const { ROLES, ROOM_STATUS, ROOM_TYPES, SLOT_STATUS } = require('../constants/domain');
const { ConflictError, ForbiddenError, NotFoundError, ValidationError } = require('../utils/errors');

async function hasAvailableSlot(interviewerId) {
  const open = await AvailabilitySlot.exists({
    interviewerId,
    status: SLOT_STATUS.UNLOCKED,
  });
  return Boolean(open);
}

async function findConferenceRoomForInterviewer(interviewerId, excludeRoomId = null) {
  const query = {
    roomType: ROOM_TYPES.CONFERENCE_ROOM,
    panelMembers: interviewerId,
  };
  if (excludeRoomId) {
    query._id = { $ne: excludeRoomId };
  }
  return Room.findOne(query).select('name code').lean();
}

async function moveInterviewerToRoom(profileId, room) {
  const profile = await InterviewerProfile.findById(profileId);
  if (!profile) return;
  if (profile.homeFloor === null || profile.homeFloor === undefined) {
    profile.homeFloor = profile.floor;
    profile.homeWing = profile.wing || '';
    profile.homeCabin = profile.cabin;
  }
  profile.floor = room.floor;
  profile.wing = room.wing || 'NORTH';
  profile.cabin = room.cabin;
  await profile.save();
}

async function restoreInterviewerHomeLocation(profileId) {
  const profile = await InterviewerProfile.findById(profileId);
  if (!profile) return;
  if (profile.homeFloor !== null && profile.homeFloor !== undefined) {
    profile.floor = profile.homeFloor;
    profile.wing = profile.homeWing || profile.wing || '';
    profile.cabin = profile.homeCabin || profile.cabin;
    profile.homeFloor = null;
    profile.homeWing = '';
    profile.homeCabin = '';
    await profile.save();
  }
}

function syncRoomType(room) {
  room.roomType =
    (room.panelMembers || []).length > 1 ? ROOM_TYPES.CONFERENCE_ROOM : ROOM_TYPES.CABIN;
}

async function populateRoom(roomId) {
  return Room.findById(roomId)
    .populate('createdByInterviewerId', 'fullName email floor cabin')
    .populate('panelMembers', 'fullName email floor cabin isCurrentlyFree')
    .populate('pendingInvites', 'fullName email floor cabin')
    .populate({
      path: 'currentInterviewId',
      select: 'round status floor cabin candidateId interviewerId startedAt scheduledAt',
      populate: [
        { path: 'candidateId', select: 'fullName email currentRound status' },
        { path: 'interviewerId', select: 'fullName' },
      ],
    })
    .lean();
}

async function listRooms() {
  return Room.find()
    .populate('createdByInterviewerId', 'fullName email floor cabin')
    .populate('panelMembers', 'fullName email floor cabin isCurrentlyFree')
    .populate('pendingInvites', 'fullName email floor cabin')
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
    wing: payload.wing || 'NORTH',
    cabin: payload.cabin,
    capacity: payload.capacity,
    roomType: payload.roomType || ROOM_TYPES.CABIN,
    status: ROOM_STATUS.AVAILABLE,
  });
  return room.toObject();
}

async function createConferenceRoom(payload, actorUser) {
  let creatorProfileId = null;
  const panelMembers = [];
  const pendingInvites = [];

  if (actorUser.role === ROLES.INTERVIEWER) {
    const profile = await InterviewerProfile.findOne({ userId: actorUser._id }).lean();
    if (!profile) {
      throw new NotFoundError('Interviewer profile not found');
    }
    const existingConf = await findConferenceRoomForInterviewer(profile._id);
    if (existingConf) {
      throw new ConflictError(
        `You are already part of conference room "${existingConf.name}". Leave or delete it before creating another.`
      );
    }
    creatorProfileId = profile._id;
    panelMembers.push(profile._id);
  }

  for (const invitedId of payload.invitedInterviewerIds || []) {
    if (!creatorProfileId || String(invitedId) !== String(creatorProfileId)) {
      const inviteeConf = await findConferenceRoomForInterviewer(invitedId);
      const inviteeOpen = await hasAvailableSlot(invitedId);
      if (inviteeConf || !inviteeOpen) {
        continue;
      }
      pendingInvites.push(invitedId);
    }
  }

  const room = await Room.create({
    name: payload.name,
    code: payload.code.toUpperCase(),
    floor: payload.floor,
    wing: payload.wing || 'NORTH',
    cabin: payload.cabin,
    capacity: payload.capacity || 6,
    roomType: panelMembers.length > 1 ? ROOM_TYPES.CONFERENCE_ROOM : ROOM_TYPES.CABIN,
    status: ROOM_STATUS.AVAILABLE,
    createdByInterviewerId: creatorProfileId,
    panelMembers,
    pendingInvites,
  });

  if (creatorProfileId) {
    await moveInterviewerToRoom(creatorProfileId, room);
  }

  return populateRoom(room._id);
}

async function inviteInterviewerToRoom(roomId, interviewerId, actorUser) {
  const room = await Room.findById(roomId);
  if (!room) {
    throw new NotFoundError('Room not found');
  }

  if (actorUser.role === ROLES.INTERVIEWER) {
    const profile = await InterviewerProfile.findOne({ userId: actorUser._id }).lean();
    if (!profile) throw new NotFoundError('Interviewer profile not found');
    if (
      room.createdByInterviewerId &&
      String(room.createdByInterviewerId) !== String(profile._id)
    ) {
      throw new ForbiddenError('Only the conference room owner can invite other interviewers.');
    }
  }

  const invitee = await InterviewerProfile.findById(interviewerId).lean();
  if (!invitee) throw new NotFoundError('Invited interviewer not found');
  if (!invitee.isCurrentlyFree || invitee.emergencyMode || invitee.unavailableForDay) {
    throw new ConflictError(`${invitee.fullName} is not currently available to join a room.`);
  }

  if (!(await hasAvailableSlot(invitee._id))) {
    throw new ConflictError(`${invitee.fullName} does not have an available slot right now and cannot be added.`);
  }

  const existingConf = await findConferenceRoomForInterviewer(invitee._id, room._id);
  if (existingConf) {
    throw new ConflictError(
      `${invitee.fullName} is already part of conference room "${existingConf.name}".`
    );
  }

  const alreadyMember = room.panelMembers.some((id) => String(id) === String(invitee._id));
  if (alreadyMember) {
    throw new ConflictError(`${invitee.fullName} is already part of this room.`);
  }

  const alreadyInvited = (room.pendingInvites || []).some(
    (id) => String(id) === String(invitee._id)
  );
  if (alreadyInvited) {
    throw new ConflictError(`${invitee.fullName} already has a pending invite.`);
  }

  if (room.panelMembers.length >= room.capacity) {
    throw new ConflictError(`Room is at full capacity (${room.capacity}).`);
  }

  room.pendingInvites.push(invitee._id);
  await room.save();

  return populateRoom(room._id);
}

async function acceptRoomInvite(roomId, actorUser) {
  const profile = await InterviewerProfile.findOne({ userId: actorUser._id }).lean();
  if (!profile) throw new NotFoundError('Interviewer profile not found');
  if (!profile.isCurrentlyFree || profile.activeInterviewId) {
    throw new ConflictError('You cannot join a conference room while you have an active candidate.');
  }

  const room = await Room.findById(roomId);
  if (!room) throw new NotFoundError('Room not found');

  const existingConf = await findConferenceRoomForInterviewer(profile._id, room._id);
  if (existingConf) {
    throw new ConflictError(
      `You are already part of conference room "${existingConf.name}" and cannot join another.`
    );
  }

  const isInvited = (room.pendingInvites || []).some((id) => String(id) === String(profile._id));
  if (!isInvited) {
    throw new ConflictError('You do not have a pending invite for this room.');
  }

  room.pendingInvites = room.pendingInvites.filter((id) => String(id) !== String(profile._id));
  if (!room.panelMembers.some((id) => String(id) === String(profile._id))) {
    room.panelMembers.push(profile._id);
  }
  syncRoomType(room);
  await room.save();

  // Temporarily shift interviewer's location to this conference room.
  await moveInterviewerToRoom(profile._id, room);

  return populateRoom(room._id);
}

async function rejectRoomInvite(roomId, actorUser) {
  const profile = await InterviewerProfile.findOne({ userId: actorUser._id }).lean();
  if (!profile) throw new NotFoundError('Interviewer profile not found');

  const room = await Room.findById(roomId);
  if (!room) throw new NotFoundError('Room not found');

  room.pendingInvites = (room.pendingInvites || []).filter(
    (id) => String(id) !== String(profile._id)
  );
  await room.save();

  return populateRoom(room._id);
}

async function joinConferenceRoom(roomId, actorUser) {
  const profile = await InterviewerProfile.findOne({ userId: actorUser._id }).lean();
  if (!profile) throw new NotFoundError('Interviewer profile not found');

  if (!profile.isCurrentlyFree || profile.activeInterviewId) {
    throw new ConflictError('You can only join a conference room when you have no active candidate.');
  }

  const room = await Room.findById(roomId);
  if (!room) throw new NotFoundError('Room not found');
  if (room.roomType !== ROOM_TYPES.CONFERENCE_ROOM) {
    throw new ConflictError('Only conference rooms support multi-interviewer assembly.');
  }

  const existingConf = await findConferenceRoomForInterviewer(profile._id, room._id);
  if (existingConf) {
    throw new ConflictError(
      `You are already part of conference room "${existingConf.name}" and cannot join another.`
    );
  }

  const alreadyMember = room.panelMembers.some((id) => String(id) === String(profile._id));
  if (!alreadyMember) {
    if (room.panelMembers.length >= room.capacity) {
      throw new ConflictError(`Conference room is at full capacity (${room.capacity}).`);
    }
    room.panelMembers.push(profile._id);
    room.pendingInvites = (room.pendingInvites || []).filter(
      (id) => String(id) !== String(profile._id)
    );
    syncRoomType(room);
    await room.save();
  }

  await moveInterviewerToRoom(profile._id, room);
  return populateRoom(room._id);
}

async function leaveConferenceRoom(roomId, actorUser) {
  const profile = await InterviewerProfile.findOne({ userId: actorUser._id }).lean();
  if (!profile) throw new NotFoundError('Interviewer profile not found');

  const room = await Room.findById(roomId);
  if (!room) throw new NotFoundError('Room not found');

  if (
    room.createdByInterviewerId &&
    String(room.createdByInterviewerId) === String(profile._id)
  ) {
    throw new ValidationError('Room owner cannot leave; delete the room or remove members instead.');
  }

  room.panelMembers = room.panelMembers.filter((id) => String(id) !== String(profile._id));
  syncRoomType(room);
  await room.save();

  await restoreInterviewerHomeLocation(profile._id);
  return populateRoom(room._id);
}

async function removeRoomMember(roomId, interviewerId, actorUser) {
  const room = await Room.findById(roomId);
  if (!room) throw new NotFoundError('Room not found');

  if (actorUser.role === ROLES.INTERVIEWER) {
    const profile = await InterviewerProfile.findOne({ userId: actorUser._id }).lean();
    if (!profile) throw new NotFoundError('Interviewer profile not found');
    if (
      room.createdByInterviewerId &&
      String(room.createdByInterviewerId) !== String(profile._id)
    ) {
      throw new ForbiddenError('Only the conference room owner can remove members.');
    }
  }

  if (
    room.createdByInterviewerId &&
    String(room.createdByInterviewerId) === String(interviewerId)
  ) {
    throw new ValidationError('Cannot remove the room owner.');
  }

  room.panelMembers = room.panelMembers.filter((id) => String(id) !== String(interviewerId));
  room.pendingInvites = (room.pendingInvites || []).filter(
    (id) => String(id) !== String(interviewerId)
  );
  syncRoomType(room);
  await room.save();

  await restoreInterviewerHomeLocation(interviewerId);
  return populateRoom(room._id);
}

async function deleteRoom(roomId, actorUser) {
  const room = await Room.findById(roomId);
  if (!room) throw new NotFoundError('Room not found');

  if (room.status === ROOM_STATUS.OCCUPIED) {
    throw new ConflictError('Cannot delete a room while an interview is currently in progress.');
  }

  if (actorUser.role === ROLES.INTERVIEWER) {
    const profile = await InterviewerProfile.findOne({ userId: actorUser._id }).lean();
    if (!profile) throw new NotFoundError('Interviewer profile not found');
    const isOwner =
      room.createdByInterviewerId &&
      String(room.createdByInterviewerId) === String(profile._id);
    const isMember = room.panelMembers.some((id) => String(id) === String(profile._id));
    if (room.createdByInterviewerId ? !isOwner : !isMember) {
      throw new ForbiddenError(
        'Only the conference room owner can delete this room.'
      );
    }
  } else if (![ROLES.HR, ROLES.ADMIN].includes(actorUser.role)) {
    throw new ForbiddenError('You do not have permission to delete rooms.');
  }

  // Restore home location for every member when the conference room is deleted.
  await Promise.all(room.panelMembers.map((id) => restoreInterviewerHomeLocation(id)));
  await Room.deleteOne({ _id: room._id });
  return { deletedRoomId: roomId, name: room.name, code: room.code };
}

async function updateRoomStatus(roomId, { status, maintenanceReason = '' }) {
  const room = await Room.findById(roomId);
  if (!room) throw new NotFoundError('Room not found');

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
  leaveConferenceRoom,
  acceptRoomInvite,
  rejectRoomInvite,
  removeRoomMember,
  inviteInterviewerToRoom,
  deleteRoom,
  updateRoomStatus,
};
