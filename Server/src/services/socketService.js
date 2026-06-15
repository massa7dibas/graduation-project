const { Server } = require("socket.io");
const jwt = require("jsonwebtoken");
const messageModel = require("../models/messageModel");
const trainingWorkspaceModel = require("../models/trainingWorkspaceModel");

let io = null;

function getSocketServer() {
  return io;
}

function getUserRoom(userId) {
  return `user:${Number(userId)}`;
}

function getConversationRoom(conversationId) {
  return `conversation:${Number(conversationId)}`;
}

function emitToUser(userId, eventName, payload) {
  if (!io) {
    return;
  }
  io.to(getUserRoom(userId)).emit(eventName, payload);
}

function emitToConversation(conversationId, eventName, payload) {
  if (!io) {
    return;
  }
  io.to(getConversationRoom(conversationId)).emit(eventName, payload);
}

async function emitPresenceForUser(userId, isOnline) {
  if (!io || !userId) {
    return;
  }
  const relatedUserIds = await messageModel.getRelatedUserIdsForUser(userId);
  const payload = {
    userId: Number(userId),
    is_online: Boolean(isOnline),
    changedAt: new Date().toISOString(),
  };
  for (const relatedUserId of relatedUserIds) {
    emitToUser(relatedUserId, "user:presence", payload);
  }
}

async function getOnlineUserIds(userIds = []) {
  if (!io || !Array.isArray(userIds) || userIds.length === 0) {
    return [];
  }

  const checks = await Promise.all(
    [...new Set(userIds.map((item) => Number(item)).filter(Boolean))].map(async (userId) => {
      const sockets = await io.in(getUserRoom(userId)).fetchSockets();
      return sockets.length > 0 ? userId : null;
    })
  );

  return checks.filter(Boolean);
}

function initSocket(server) {
  io = new Server(server, {
    cors: {
      origin: "*",
    },
  });

  io.use((socket, next) => {
    try {
      const token =
        socket.handshake.auth?.token ||
        socket.handshake.headers?.authorization?.replace(/^Bearer\s+/i, "") ||
        socket.handshake.query?.token;

      if (!token) {
        return next(new Error("Authentication required"));
      }

      const payload = jwt.verify(token, process.env.JWT_SECRET || "internova_dev_secret");
      socket.user = payload;
      socket.deviceId = String(socket.handshake.auth?.deviceId || socket.handshake.query?.deviceId || "");
      return next();
    } catch (_error) {
      return next(new Error("Invalid or expired token"));
    }
  });

  io.on("connection", async (socket) => {
    const userId = Number(socket.user?.id);
    if (!userId) {
      socket.disconnect(true);
      return;
    }
    // eslint-disable-next-line no-console
    console.log(`[socket] connected user=${userId} device=${socket.deviceId || "unknown"} id=${socket.id}`);

    socket.join(getUserRoom(userId));
    await emitPresenceForUser(userId, true);

    socket.on("conversation:join", async (conversationId) => {
      const allowed = await messageModel.userCanAccessConversation({
        conversationId: Number(conversationId),
        userId,
      });
      if (!allowed) {
        return;
      }

      socket.join(getConversationRoom(conversationId));
      emitToConversation(conversationId, "presence:update", {
        conversationId: Number(conversationId),
        userId,
      });
    });

    socket.on("conversation:leave", (conversationId) => {
      socket.leave(getConversationRoom(conversationId));
    });

    socket.on("call:ring", async (payload = {}) => {
      const conversationId = Number(payload.conversationId);
      const callId = String(payload.callId || "").trim();
      const isMeeting = Boolean(payload.isMeeting);
      const meetingId = Number(payload.meetingId);
      if (!conversationId || !callId) {
        return;
      }

      const allowed = await messageModel.userCanAccessConversation({
        conversationId,
        userId,
      });
      if (!allowed) {
        return;
      }

      const participantIds = await messageModel.getConversationParticipantIds(conversationId);
      const targetUserIds = participantIds.filter((id) => Number(id) !== userId);
      const eventPayload = {
        conversationId,
        callId,
        fromUserId: userId,
        fromDeviceId: socket.deviceId || null,
        fromUserName:
          String(socket.user?.fullName || socket.user?.full_name || socket.user?.email || "Unknown"),
        isMeeting,
        meetingId: meetingId || null,
        initiatedAt: new Date().toISOString(),
      };
      // eslint-disable-next-line no-console
      console.log(`[call:ring] from=${userId} device=${socket.deviceId || "unknown"} conv=${conversationId} call=${callId}`);

      for (const targetUserId of targetUserIds) {
        emitToUser(targetUserId, "call:incoming", eventPayload);
      }
      emitToUser(userId, "call:outgoing", eventPayload);
    });

    socket.on("call:accept", async (payload = {}) => {
      const conversationId = Number(payload.conversationId);
      const callId = String(payload.callId || "").trim();
      const isMeeting = Boolean(payload.isMeeting);
      const meetingId = Number(payload.meetingId);
      if (!conversationId || !callId) {
        return;
      }

      const allowed = await messageModel.userCanAccessConversation({
        conversationId,
        userId,
      });
      if (!allowed) {
        return;
      }

      const participantIds = await messageModel.getConversationParticipantIds(conversationId);
      if (isMeeting && meetingId) {
        const meeting = await trainingWorkspaceModel.getMeetingById(meetingId);
        const isParticipant =
          meeting &&
          (Number(meeting.trainer_id) === Number(userId) ||
            Number(meeting.trainee_id) === Number(userId));
        if (isParticipant) {
          await trainingWorkspaceModel.updateMeetingStatus({
            meetingId,
            status: "done",
          });
        }
      }
      const eventPayload = {
        conversationId,
        callId,
        answeredByUserId: userId,
        answeredByDeviceId: socket.deviceId || null,
        isMeeting,
        meetingId: meetingId || null,
        answeredAt: new Date().toISOString(),
      };
      // eslint-disable-next-line no-console
      console.log(`[call:accept] by=${userId} device=${socket.deviceId || "unknown"} conv=${conversationId} call=${callId}`);

      for (const participantId of participantIds) {
        emitToUser(participantId, "call:accepted", eventPayload);
      }
    });

    socket.on("call:end", async (payload = {}) => {
      const conversationId = Number(payload.conversationId);
      const callId = String(payload.callId || "").trim();
      if (!conversationId || !callId) {
        return;
      }

      const allowed = await messageModel.userCanAccessConversation({
        conversationId,
        userId,
      });
      if (!allowed) {
        return;
      }

      const participantIds = await messageModel.getConversationParticipantIds(conversationId);
      const eventPayload = {
        conversationId,
        callId,
        endedByUserId: userId,
        endedByDeviceId: socket.deviceId || null,
        endedAt: new Date().toISOString(),
      };
      // eslint-disable-next-line no-console
      console.log(`[call:end] by=${userId} device=${socket.deviceId || "unknown"} conv=${conversationId} call=${callId}`);

      for (const participantId of participantIds) {
        emitToUser(participantId, "call:ended", eventPayload);
      }
    });

    socket.on("call:screen-share-ended", async (payload = {}) => {
      const conversationId = Number(payload.conversationId);
      const callId = String(payload.callId || "").trim();
      if (!conversationId || !callId) {
        return;
      }

      const allowed = await messageModel.userCanAccessConversation({
        conversationId,
        userId,
      });
      if (!allowed) {
        return;
      }

      const participantIds = await messageModel.getConversationParticipantIds(conversationId);
      const eventPayload = {
        conversationId,
        callId,
        endedByUserId: userId,
        endedByDeviceId: socket.deviceId || null,
        endedAt: new Date().toISOString(),
      };
      for (const participantId of participantIds) {
        if (Number(participantId) !== userId) {
          emitToUser(participantId, "call:screen-share-ended", eventPayload);
        }
      }
    });

    socket.on("call:offer", async (payload = {}) => {
      const conversationId = Number(payload.conversationId);
      const callId = String(payload.callId || "").trim();
      const sdp = payload.sdp;
      const type = String(payload.type || "offer");
      if (!conversationId || !callId || !sdp) return;

      const allowed = await messageModel.userCanAccessConversation({ conversationId, userId });
      if (!allowed) return;

      const participantIds = await messageModel.getConversationParticipantIds(conversationId);
      const eventPayload = {
        conversationId,
        callId,
        sdp,
        type,
        fromUserId: userId,
        fromDeviceId: socket.deviceId || null,
      };
      for (const participantId of participantIds) {
        if (Number(participantId) !== userId) {
          emitToUser(participantId, "call:offer", eventPayload);
        }
      }
    });

    socket.on("call:answer", async (payload = {}) => {
      const conversationId = Number(payload.conversationId);
      const callId = String(payload.callId || "").trim();
      const sdp = payload.sdp;
      const type = String(payload.type || "answer");
      if (!conversationId || !callId || !sdp) return;

      const allowed = await messageModel.userCanAccessConversation({ conversationId, userId });
      if (!allowed) return;

      const participantIds = await messageModel.getConversationParticipantIds(conversationId);
      const eventPayload = {
        conversationId,
        callId,
        sdp,
        type,
        fromUserId: userId,
        fromDeviceId: socket.deviceId || null,
      };
      for (const participantId of participantIds) {
        if (Number(participantId) !== userId) {
          emitToUser(participantId, "call:answer", eventPayload);
        }
      }
    });

    socket.on("call:ice-candidate", async (payload = {}) => {
      const conversationId = Number(payload.conversationId);
      const callId = String(payload.callId || "").trim();
      const candidate = String(payload.candidate || "").trim();
      const sdpMid = payload.sdpMid == null ? null : String(payload.sdpMid);
      const sdpMLineIndex =
        payload.sdpMLineIndex == null ? null : Number(payload.sdpMLineIndex);
      if (!conversationId || !callId || !candidate) return;

      const allowed = await messageModel.userCanAccessConversation({ conversationId, userId });
      if (!allowed) return;

      const participantIds = await messageModel.getConversationParticipantIds(conversationId);
      const eventPayload = {
        conversationId,
        callId,
        candidate,
        sdpMid,
        sdpMLineIndex,
        fromUserId: userId,
        fromDeviceId: socket.deviceId || null,
      };
      for (const participantId of participantIds) {
        if (Number(participantId) !== userId) {
          emitToUser(participantId, "call:ice-candidate", eventPayload);
        }
      }
    });

    socket.on("disconnect", (reason) => {
      // eslint-disable-next-line no-console
      console.log(`[socket] disconnected user=${userId} device=${socket.deviceId || "unknown"} reason=${reason}`);
      setTimeout(async () => {
        const stillOnline = (await getOnlineUserIds([userId])).length > 0;
        if (!stillOnline) {
          await emitPresenceForUser(userId, false);
        }
      }, 300);
    });
  });

  return io;
}

module.exports = {
  initSocket,
  getSocketServer,
  emitToUser,
  emitToConversation,
  getOnlineUserIds,
};
