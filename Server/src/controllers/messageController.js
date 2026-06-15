const messageModel = require("../models/messageModel");
const userModel = require("../models/userModel");
const universityModel = require("../models/universityModel");
const companyModel = require("../models/companyModel");
const assignmentModel = require("../models/assignmentModel");
const { emitToConversation, emitToUser, getOnlineUserIds } = require("../services/socketService");

function pickBestLastSeen(...values) {
  let best = null;
  for (const value of values) {
    if (!value) continue;
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) continue;
    if (!best || date > best) {
      best = date;
    }
  }
  return best ? best.toISOString() : null;
}

async function attachPresence(items = [], options = {}) {
  if (!Array.isArray(items) || items.length === 0) {
    return [];
  }

  const idKey = options.idKey || "id";
  const onlineIds = await getOnlineUserIds(
    items.map((item) => Number(item[idKey] || 0)).filter(Boolean)
  );
  const onlineSet = new Set(onlineIds.map((id) => Number(id)));

  return items.map((item) => {
    const userId = Number(item[idKey] || 0);
    const lastSeenAt = pickBestLastSeen(
      item.last_seen_at,
      item.other_user_chat_last_seen_at,
      item.desktop_last_seen_at,
      item.other_user_desktop_last_seen_at
    );
    return {
      ...item,
      is_online: onlineSet.has(userId),
      last_seen_at: lastSeenAt,
      is_desktop_online: Boolean(
        item.desktop_presence_active ||
          item.other_user_desktop_presence_active
      ) && Boolean(
        item.desktop_last_seen_at || item.other_user_desktop_last_seen_at
      ),
    };
  });
}

function isAllowedDirectPair(currentRole, otherRole) {
  const pairs = new Set([
    "admin:hr",
    "hr:admin",
    "admin:university",
    "university:admin",
    "hr:university",
    "university:hr",
    "trainer:trainee",
    "trainee:trainer",
  ]);
  return pairs.has(`${currentRole}:${otherRole}`);
}

async function getMessagesBootstrap(req, res, next) {
  try {
    const [contacts, conversations] = await Promise.all([
      messageModel.getAvailableContactsForUser(req.user),
      messageModel.getConversationSummaries(req.user.id),
    ]);

    const [contactsWithPresence, conversationsWithPresence] = await Promise.all([
      attachPresence(contacts, { idKey: "id" }),
      attachPresence(conversations, { idKey: "other_user_id" }),
    ]);

    return res.json({ contacts: contactsWithPresence, conversations: conversationsWithPresence });
  } catch (error) {
    return next(error);
  }
}

async function createDirectConversation(req, res, next) {
  try {
    const otherUserId = Number(req.body?.otherUserId);
    if (!otherUserId) {
      return res.status(400).json({ message: "otherUserId is required" });
    }

    if (otherUserId === Number(req.user.id)) {
      return res.status(400).json({ message: "You cannot open a conversation with yourself" });
    }

    const otherUser = await userModel.getUserById(otherUserId);
    if (!otherUser) {
      return res.status(404).json({ message: "Target user not found" });
    }

    if (!isAllowedDirectPair(req.user.role, otherUser.role)) {
      return res.status(403).json({ message: "Direct conversation is not allowed for these roles" });
    }

    if (
      (req.user.role === "trainer" && otherUser.role === "trainee") ||
      (req.user.role === "trainee" && otherUser.role === "trainer")
    ) {
      const assignment =
        req.user.role === "trainer"
          ? await assignmentModel.getAssignmentByTrainee(otherUserId)
          : await assignmentModel.getAssignmentByTrainee(req.user.id);

      if (
        !assignment ||
        Number(assignment.trainer_id) !== Number(req.user.role === "trainer" ? req.user.id : otherUserId)
      ) {
        return res.status(403).json({ message: "Trainer and trainee must be assigned to each other" });
      }
    }

    const conversationId = await messageModel.ensureDirectConversation({
      currentUserId: req.user.id,
      otherUserId,
      createdByUserId: req.user.id,
    });

    const conversation = await messageModel.getConversationByIdForUser({
      conversationId,
      userId: req.user.id,
    });

    const [conversationWithPresence] = await attachPresence(
      conversation ? [conversation] : [],
      { idKey: "other_user_id" }
    );

    return res.status(201).json({ conversation: conversationWithPresence || conversation });
  } catch (error) {
    return next(error);
  }
}

async function createOrGetContractConversation(req, res, next) {
  try {
    const contractId = Number(req.params.contractId);
    if (!contractId) {
      return res.status(400).json({ message: "Valid contractId is required" });
    }

    const contract = await universityModel.getContractById(contractId);
    if (!contract) {
      return res.status(404).json({ message: "Contract not found" });
    }

    let universityUserId = Number(contract.requested_by_university_user_id);
    let hrUserId = Number(contract.reviewed_by_hr_user_id || 0);

    if (!universityUserId) {
      const university = await universityModel.getUniversityProfileById(contract.university_id);
      universityUserId = Number(university?.admin_user_id || 0);
    }

    if (!hrUserId) {
      const company = await companyModel.getCompanyById(contract.company_id);
      hrUserId = Number(company?.created_by_hr_user_id || 0);
      if (!hrUserId) {
        const hrUsers = await userModel.getUsersByRoleAndCompany("hr", contract.company_id);
        hrUserId = Number(hrUsers[0]?.id || 0);
      }
    }

    if (!universityUserId || !hrUserId) {
      return res.status(409).json({ message: "Could not resolve contract conversation participants" });
    }

    const allowed =
      (req.user.role === "university" && Number(req.user.id) === universityUserId) ||
      (req.user.role === "hr" && Number(req.user.company_id) === Number(contract.company_id));

    if (!allowed) {
      return res.status(403).json({ message: "You cannot open this contract conversation" });
    }

    const conversationId = await messageModel.ensureContractConversation({
      contractId,
      universityUserId,
      hrUserId,
      createdByUserId: req.user.id,
    });

    const conversation = await messageModel.getConversationByIdForUser({
      conversationId,
      userId: req.user.id,
    });

    const [conversationWithPresence] = await attachPresence(
      conversation ? [conversation] : [],
      { idKey: "other_user_id" }
    );

    return res.status(201).json({ conversation: conversationWithPresence || conversation });
  } catch (error) {
    return next(error);
  }
}

async function getConversationMessages(req, res, next) {
  try {
    const conversationId = Number(req.params.conversationId);
    if (!conversationId) {
      return res.status(400).json({ message: "Valid conversationId is required" });
    }

    const [conversation, messages] = await Promise.all([
      messageModel.getConversationByIdForUser({ conversationId, userId: req.user.id }),
      messageModel.getConversationMessages({ conversationId, userId: req.user.id }),
    ]);

    if (!conversation || !messages) {
      return res.status(404).json({ message: "Conversation not found" });
    }

    const [conversationWithPresence] = await attachPresence([conversation], {
      idKey: "other_user_id",
    });

    await messageModel.markConversationDelivered({ conversationId, userId: req.user.id });
    emitToConversation(conversationId, "message:delivered", {
      conversationId,
      deliveredToUserId: req.user.id,
    });
    return res.json({ conversation: conversationWithPresence || conversation, messages });
  } catch (error) {
    return next(error);
  }
}

async function sendConversationMessage(req, res, next) {
  try {
    const conversationId = Number(req.params.conversationId);
    const textContent = String(req.body?.textContent || "").trim();
    const files = Array.isArray(req.files) ? req.files : [];

    if (!conversationId) {
      return res.status(400).json({ message: "Valid conversationId is required" });
    }

    if (!textContent && files.length === 0) {
      return res.status(400).json({ message: "Message text or attachment is required" });
    }

    const canAccess = await messageModel.userCanAccessConversation({
      conversationId,
      userId: req.user.id,
    });
    if (!canAccess) {
      return res.status(404).json({ message: "Conversation not found" });
    }

    const participantIds = await messageModel.getConversationParticipantIds(conversationId);
    const recipientIds = participantIds.filter((participantId) => participantId !== Number(req.user.id));
    const deliveredUserIds = await getOnlineUserIds(recipientIds);

    const message = await messageModel.createMessage({
      conversationId,
      senderUserId: req.user.id,
      textContent,
      deliveredUserIds,
      attachments: files.map((file) => ({
        filePath: `/uploads/chat-attachments/${file.filename}`,
        originalName: file.originalname,
        mimeType: file.mimetype,
        fileSize: file.size,
      })),
    });

    emitToConversation(conversationId, "message:new", { conversationId, message });
    recipientIds.forEach((recipientId) => {
      emitToUser(recipientId, "conversation:updated", { conversationId });
    });

    return res.status(201).json({ message });
  } catch (error) {
    return next(error);
  }
}

async function markConversationRead(req, res, next) {
  try {
    const conversationId = Number(req.params.conversationId);
    if (!conversationId) {
      return res.status(400).json({ message: "Valid conversationId is required" });
    }

    const canAccess = await messageModel.userCanAccessConversation({
      conversationId,
      userId: req.user.id,
    });
    if (!canAccess) {
      return res.status(404).json({ message: "Conversation not found" });
    }

    await messageModel.markConversationRead({ conversationId, userId: req.user.id });
    emitToConversation(conversationId, "message:read", {
      conversationId,
      readByUserId: req.user.id,
    });

    return res.json({ message: "Conversation marked as read" });
  } catch (error) {
    return next(error);
  }
}

async function deleteConversationMessage(req, res, next) {
  try {
    const conversationId = Number(req.params.conversationId);
    const messageId = Number(req.params.messageId);
    if (!conversationId || !messageId) {
      return res.status(400).json({ message: "Valid conversationId and messageId are required" });
    }

    const deletedMessage = await messageModel.deleteMessage({
      conversationId,
      messageId,
      userId: req.user.id,
    });

    if (deletedMessage === false) {
      return res.status(403).json({ message: "Only the sender can delete this message" });
    }

    if (!deletedMessage) {
      return res.status(404).json({ message: "Message not found" });
    }

    emitToConversation(conversationId, "message:deleted", {
      conversationId,
      message: deletedMessage,
    });

    return res.json({ message: "Message deleted successfully", deletedMessage });
  } catch (error) {
    return next(error);
  }
}

async function setMessageReaction(req, res, next) {
  try {
    const conversationId = Number(req.params.conversationId);
    const messageId = Number(req.params.messageId);
    const reaction = String(req.body?.reaction || "").trim();

    if (!conversationId || !messageId) {
      return res.status(400).json({ message: "Valid conversationId and messageId are required" });
    }
    if (!reaction) {
      return res.status(400).json({ message: "reaction is required" });
    }

    const reactions = await messageModel.upsertMessageReaction({
      conversationId,
      messageId,
      userId: req.user.id,
      reaction,
    });

    if (reactions === false) {
      return res.status(403).json({ message: "You cannot react in this conversation" });
    }
    if (reactions === null) {
      return res.status(404).json({ message: "Message not found" });
    }

    emitToConversation(conversationId, "message:reaction", {
      conversationId,
      messageId,
      userId: req.user.id,
      reaction,
      reactions,
    });
    const participantIds = await messageModel.getConversationParticipantIds(conversationId);
    participantIds.forEach((participantId) => {
      emitToUser(participantId, "conversation:updated", { conversationId });
    });

    return res.status(201).json({ message: "Reaction saved", reactions });
  } catch (error) {
    return next(error);
  }
}

async function clearMessageReaction(req, res, next) {
  try {
    const conversationId = Number(req.params.conversationId);
    const messageId = Number(req.params.messageId);

    if (!conversationId || !messageId) {
      return res.status(400).json({ message: "Valid conversationId and messageId are required" });
    }

    const reactions = await messageModel.clearMessageReaction({
      conversationId,
      messageId,
      userId: req.user.id,
    });

    if (reactions === false) {
      return res.status(403).json({ message: "You cannot react in this conversation" });
    }
    if (reactions === null) {
      return res.status(404).json({ message: "Message not found" });
    }

    emitToConversation(conversationId, "message:reaction", {
      conversationId,
      messageId,
      userId: req.user.id,
      reaction: null,
      reactions,
    });
    const participantIds = await messageModel.getConversationParticipantIds(conversationId);
    participantIds.forEach((participantId) => {
      emitToUser(participantId, "conversation:updated", { conversationId });
    });

    return res.json({ message: "Reaction removed", reactions });
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  getMessagesBootstrap,
  createDirectConversation,
  createOrGetContractConversation,
  getConversationMessages,
  sendConversationMessage,
  markConversationRead,
  deleteConversationMessage,
  setMessageReaction,
  clearMessageReaction,
};
