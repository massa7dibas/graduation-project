const pool = require("../config/db");

function normalizeAttachmentKind(mimeType = "", originalName = "") {
  const lowerMime = String(mimeType || "").toLowerCase();
  const lowerName = String(originalName || "").toLowerCase();

  if (lowerMime.startsWith("image/") || /\.(png|jpe?g|gif|webp)$/i.test(lowerName)) {
    return "image";
  }

  if (lowerMime.startsWith("video/") || /\.(mp4|mov|avi|mkv|webm)$/i.test(lowerName)) {
    return "video";
  }

  if (lowerMime.startsWith("audio/") || /\.(wav|m4a|aac|mp3|ogg|opus)$/i.test(lowerName)) {
    return "audio";
  }

  if (
    lowerMime.includes("pdf") ||
    lowerMime.includes("word") ||
    lowerMime.includes("excel") ||
    lowerMime.includes("powerpoint") ||
    /\.(pdf|docx?|xlsx?|pptx?|txt|zip|rar)$/i.test(lowerName)
  ) {
    return "document";
  }

  return "other";
}

function mapMessageStatus(receipt) {
  if (!receipt) {
    return "sent";
  }
  if (receipt.read_at) {
    return "read";
  }
  if (receipt.delivered_at) {
    return "delivered";
  }
  return "sent";
}

async function getConversationAttachmentMap(messageIds = []) {
  if (!Array.isArray(messageIds) || messageIds.length === 0) {
    return {};
  }

  const [rows] = await pool.query(
    `SELECT id, message_id, file_path, original_name, mime_type, file_size, attachment_kind, created_at
     FROM conversation_message_attachments
     WHERE message_id IN (?)
     ORDER BY id ASC`,
    [messageIds]
  );

  return rows.reduce((accumulator, row) => {
    const messageId = Number(row.message_id);
    if (!accumulator[messageId]) {
      accumulator[messageId] = [];
    }
    accumulator[messageId].push(row);
    return accumulator;
  }, {});
}

async function getConversationReactionMap(messageIds = []) {
  if (!Array.isArray(messageIds) || messageIds.length === 0) {
    return {};
  }

  const [rows] = await pool.query(
    `SELECT message_id, reaction, COUNT(*) AS total
     FROM conversation_message_reactions
     WHERE message_id IN (?)
     GROUP BY message_id, reaction
     ORDER BY message_id ASC`,
    [messageIds]
  );

  return rows.reduce((accumulator, row) => {
    const messageId = Number(row.message_id);
    if (!accumulator[messageId]) {
      accumulator[messageId] = [];
    }
    accumulator[messageId].push({
      reaction: row.reaction,
      total: Number(row.total || 0),
    });
    return accumulator;
  }, {});
}

async function userCanAccessConversation({ conversationId, userId }) {
  const [rows] = await pool.query(
    `SELECT 1
     FROM conversation_participants
     WHERE conversation_id = ? AND user_id = ?
     LIMIT 1`,
    [conversationId, userId]
  );
  return Boolean(rows[0]);
}

async function getConversationParticipantIds(conversationId) {
  const [rows] = await pool.query(
    `SELECT user_id
     FROM conversation_participants
     WHERE conversation_id = ?
     ORDER BY user_id ASC`,
    [conversationId]
  );
  return rows.map((row) => Number(row.user_id));
}

async function getRelatedUserIdsForUser(userId) {
  const [rows] = await pool.query(
    `SELECT DISTINCT cp_other.user_id
     FROM conversation_participants mine
     INNER JOIN conversation_participants cp_other
       ON cp_other.conversation_id = mine.conversation_id
      AND cp_other.user_id <> mine.user_id
     WHERE mine.user_id = ?`,
    [userId]
  );

  return rows.map((row) => Number(row.user_id)).filter(Boolean);
}

async function getConversationByIdForUser({ conversationId, userId }) {
  const [rows] = await pool.query(
    `SELECT
        c.id,
        c.conversation_type,
        c.contract_id,
        c.created_by_user_id,
        c.created_at,
        c.updated_at,
        other.id AS other_user_id,
        other.full_name AS other_user_name,
        other.email AS other_user_email,
        other.role AS other_user_role,
        other.desktop_last_seen_at AS other_user_desktop_last_seen_at,
        other.desktop_presence_active AS other_user_desktop_presence_active,
        cp_other.last_seen_at AS other_user_chat_last_seen_at,
        company.name AS contract_company_name,
        university.name AS contract_university_name,
        contract.status AS contract_status
     FROM conversations c
     INNER JOIN conversation_participants mine
       ON mine.conversation_id = c.id AND mine.user_id = ?
     INNER JOIN conversation_participants cp_other
       ON cp_other.conversation_id = c.id AND cp_other.user_id <> mine.user_id
     INNER JOIN users other ON other.id = cp_other.user_id
     LEFT JOIN university_company_contracts contract ON contract.id = c.contract_id
     LEFT JOIN companies company ON company.id = contract.company_id
     LEFT JOIN university_profiles university ON university.id = contract.university_id
     WHERE c.id = ?
     LIMIT 1`,
    [userId, conversationId]
  );

  return rows[0] || null;
}

async function getConversationSummaries(userId) {
  const [rows] = await pool.query(
    `SELECT
        c.id,
        c.conversation_type,
        c.contract_id,
        c.updated_at,
        other.id AS other_user_id,
        other.full_name AS other_user_name,
        other.email AS other_user_email,
        other.role AS other_user_role,
        other.desktop_last_seen_at AS other_user_desktop_last_seen_at,
        other.desktop_presence_active AS other_user_desktop_presence_active,
        cp_other.last_seen_at AS other_user_chat_last_seen_at,
        msg.id AS last_message_id,
        msg.sender_user_id AS last_message_sender_user_id,
        msg.text_content AS last_message_text,
        msg.deleted_at AS last_message_deleted_at,
        msg.created_at AS last_message_created_at,
        sender.full_name AS last_message_sender_name,
        company.name AS contract_company_name,
        university.name AS contract_university_name,
        contract.status AS contract_status,
        (
          SELECT COUNT(*)
          FROM conversation_message_receipts receipt
          INNER JOIN conversation_messages unread_msg ON unread_msg.id = receipt.message_id
          WHERE unread_msg.conversation_id = c.id
            AND receipt.recipient_user_id = mine.user_id
            AND receipt.read_at IS NULL
            AND unread_msg.deleted_at IS NULL
        ) AS unread_count
     FROM conversations c
     INNER JOIN conversation_participants mine
       ON mine.conversation_id = c.id AND mine.user_id = ?
     INNER JOIN conversation_participants cp_other
       ON cp_other.conversation_id = c.id AND cp_other.user_id <> mine.user_id
     INNER JOIN users other ON other.id = cp_other.user_id
     LEFT JOIN conversation_messages msg ON msg.id = c.last_message_id
     LEFT JOIN users sender ON sender.id = msg.sender_user_id
     LEFT JOIN university_company_contracts contract ON contract.id = c.contract_id
     LEFT JOIN companies company ON company.id = contract.company_id
     LEFT JOIN university_profiles university ON university.id = contract.university_id
     ORDER BY COALESCE(msg.created_at, c.updated_at) DESC, c.id DESC`,
    [userId]
  );

  return rows.map((row) => ({
    ...row,
    unread_count: Number(row.unread_count || 0),
  }));
}

async function getAvailableContactsForUser(user) {
  const userId = Number(user?.id);
  if (!userId || !user?.role) {
    return [];
  }

  if (user.role === "admin") {
    const [rows] = await pool.query(
      `SELECT
          u.id,
          u.full_name,
          u.email,
          u.role,
          u.company_id,
          u.university_id,
          u.desktop_last_seen_at,
          u.desktop_presence_active,
          c.name AS company_name,
          up.name AS university_name
       FROM users u
       LEFT JOIN companies c ON c.id = u.company_id
       LEFT JOIN university_profiles up ON up.id = u.university_id
       WHERE u.role IN ('hr', 'university')
       ORDER BY u.role ASC, u.full_name ASC`
    );
    return rows;
  }

  if (user.role === "university") {
    const [rows] = await pool.query(
      `SELECT DISTINCT
          target.id,
          target.full_name,
          target.email,
          target.role,
          target.company_id,
          target.university_id,
          target.desktop_last_seen_at,
          target.desktop_presence_active,
          c.name AS company_name,
          NULL AS university_name
       FROM university_company_contracts contract
       INNER JOIN users target
         ON target.company_id = contract.company_id
        AND target.role = 'hr'
       LEFT JOIN companies c ON c.id = target.company_id
       WHERE contract.university_id = ?
       UNION
       SELECT
          admin.id,
          admin.full_name,
          admin.email,
          admin.role,
          admin.company_id,
          admin.university_id,
          admin.desktop_last_seen_at,
          admin.desktop_presence_active,
          NULL AS company_name,
          NULL AS university_name
       FROM users admin
       WHERE admin.role = 'admin'
       ORDER BY role ASC, full_name ASC`,
      [user.university_id]
    );
    return rows;
  }

  if (user.role === "hr") {
    const [rows] = await pool.query(
      `SELECT DISTINCT
          target.id,
          target.full_name,
          target.email,
          target.role,
          target.company_id,
          target.university_id,
          target.desktop_last_seen_at,
          target.desktop_presence_active,
          NULL AS company_name,
          up.name AS university_name
       FROM university_company_contracts contract
       INNER JOIN university_profiles up ON up.id = contract.university_id
       INNER JOIN users target
         ON target.id = up.admin_user_id
       WHERE contract.company_id = ?
       UNION
       SELECT
          admin.id,
          admin.full_name,
          admin.email,
          admin.role,
          admin.company_id,
          admin.university_id,
          admin.desktop_last_seen_at,
          admin.desktop_presence_active,
          NULL AS company_name,
          NULL AS university_name
       FROM users admin
       WHERE admin.role = 'admin'
       ORDER BY role ASC, full_name ASC`,
      [user.company_id]
    );
    return rows;
  }

  if (user.role === "trainer") {
    const [rows] = await pool.query(
      `SELECT
          trainee.id,
          trainee.full_name,
          trainee.email,
          trainee.role,
          trainee.company_id,
          trainee.university_id,
          trainee.desktop_last_seen_at,
          trainee.desktop_presence_active,
          c.name AS company_name,
          NULL AS university_name
       FROM trainer_assignments assignment
       INNER JOIN users trainee ON trainee.id = assignment.trainee_id
       LEFT JOIN companies c ON c.id = trainee.company_id
       WHERE assignment.trainer_id = ?
       ORDER BY trainee.full_name ASC`,
      [userId]
    );
    return rows;
  }

  if (user.role === "trainee") {
    const [rows] = await pool.query(
      `SELECT
          trainer.id,
          trainer.full_name,
          trainer.email,
          trainer.role,
          trainer.company_id,
          trainer.university_id,
          trainer.desktop_last_seen_at,
          trainer.desktop_presence_active,
          c.name AS company_name,
          NULL AS university_name
       FROM trainer_assignments assignment
       INNER JOIN users trainer ON trainer.id = assignment.trainer_id
       LEFT JOIN companies c ON c.id = trainer.company_id
       WHERE assignment.trainee_id = ?
       ORDER BY trainer.full_name ASC`,
      [userId]
    );
    return rows;
  }

  return [];
}

async function findDirectConversationBetweenUsers(userIdA, userIdB) {
  const [rows] = await pool.query(
    `SELECT c.id
     FROM conversations c
     INNER JOIN conversation_participants cp1
       ON cp1.conversation_id = c.id AND cp1.user_id = ?
     INNER JOIN conversation_participants cp2
       ON cp2.conversation_id = c.id AND cp2.user_id = ?
     WHERE c.conversation_type = 'direct'
       AND (
         SELECT COUNT(*)
         FROM conversation_participants count_cp
         WHERE count_cp.conversation_id = c.id
       ) = 2
     LIMIT 1`,
    [userIdA, userIdB]
  );

  return rows[0]?.id || null;
}

async function createConversationRecord({
  conversationType,
  contractId = null,
  createdByUserId = null,
  participantIds = [],
}) {
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();
    const [result] = await connection.query(
      `INSERT INTO conversations (conversation_type, contract_id, created_by_user_id)
       VALUES (?, ?, ?)`,
      [conversationType, contractId, createdByUserId]
    );

    const values = participantIds.map((participantId) => [result.insertId, participantId]);
    await connection.query(
      `INSERT INTO conversation_participants (conversation_id, user_id)
       VALUES ?`,
      [values]
    );

    await connection.commit();
    return result.insertId;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

async function ensureDirectConversation({ currentUserId, otherUserId, createdByUserId }) {
  const existingId = await findDirectConversationBetweenUsers(currentUserId, otherUserId);
  if (existingId) {
    return existingId;
  }

  return createConversationRecord({
    conversationType: "direct",
    createdByUserId,
    participantIds: [currentUserId, otherUserId],
  });
}

async function ensureContractConversation({
  contractId,
  universityUserId,
  hrUserId,
  createdByUserId,
}) {
  const [rows] = await pool.query(
    `SELECT c.id
     FROM conversations c
     INNER JOIN conversation_participants cp1
       ON cp1.conversation_id = c.id AND cp1.user_id = ?
     INNER JOIN conversation_participants cp2
       ON cp2.conversation_id = c.id AND cp2.user_id = ?
     WHERE c.conversation_type = 'contract'
       AND c.contract_id = ?
     LIMIT 1`,
    [universityUserId, hrUserId, contractId]
  );

  if (rows[0]?.id) {
    return rows[0].id;
  }

  return createConversationRecord({
    conversationType: "contract",
    contractId,
    createdByUserId,
    participantIds: [universityUserId, hrUserId],
  });
}

async function touchConversationActivity(conversationId, connection = pool) {
  await connection.query(
    `UPDATE conversations
     SET updated_at = CURRENT_TIMESTAMP
     WHERE id = ?`,
    [conversationId]
  );
}

async function getConversationMessages({ conversationId, userId, limit = 100 }) {
  const canAccess = await userCanAccessConversation({ conversationId, userId });
  if (!canAccess) {
    return null;
  }

  const [rows] = await pool.query(
    `SELECT
        m.id,
        m.conversation_id,
        m.sender_user_id,
        sender.full_name AS sender_name,
        sender.role AS sender_role,
        m.text_content,
        m.deleted_at,
        m.deleted_by_user_id,
        m.created_at,
        m.updated_at,
        receipt.recipient_user_id,
        receipt.sent_at,
        receipt.delivered_at,
        receipt.read_at,
        my_reaction.reaction AS my_reaction
     FROM conversation_messages m
     INNER JOIN users sender ON sender.id = m.sender_user_id
     LEFT JOIN conversation_message_receipts receipt
       ON receipt.message_id = m.id AND receipt.recipient_user_id <> m.sender_user_id
     LEFT JOIN conversation_message_reactions my_reaction
       ON my_reaction.message_id = m.id AND my_reaction.user_id = ?
     WHERE m.conversation_id = ?
     ORDER BY m.created_at DESC, m.id DESC
     LIMIT ?`,
    [userId, conversationId, Number(limit)]
  );

  const sorted = [...rows].reverse();
  const messageIds = sorted.map((row) => Number(row.id));
  const [attachmentMap, reactionMap] = await Promise.all([
    getConversationAttachmentMap(messageIds),
    getConversationReactionMap(messageIds),
  ]);

  return sorted.map((row) => ({
    id: row.id,
    conversation_id: row.conversation_id,
    sender_user_id: row.sender_user_id,
    sender_name: row.sender_name,
    sender_role: row.sender_role,
    text_content: row.text_content,
    deleted_at: row.deleted_at,
    deleted_by_user_id: row.deleted_by_user_id,
    created_at: row.created_at,
    updated_at: row.updated_at,
    attachments: attachmentMap[Number(row.id)] || [],
    my_reaction: row.my_reaction || null,
    reactions: reactionMap[Number(row.id)] || [],
    status:
      Number(row.sender_user_id) === Number(userId)
        ? mapMessageStatus(row.recipient_user_id ? row : null)
        : null,
  }));
}

async function upsertMessageReaction({
  conversationId,
  messageId,
  userId,
  reaction,
}) {
  const [rows] = await pool.query(
    `SELECT id
     FROM conversation_messages
     WHERE id = ? AND conversation_id = ?
     LIMIT 1`,
    [messageId, conversationId]
  );
  if (!rows[0]) {
    return null;
  }

  const canAccess = await userCanAccessConversation({ conversationId, userId });
  if (!canAccess) {
    return false;
  }

  await pool.query(
    `INSERT INTO conversation_message_reactions (message_id, user_id, reaction)
     VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE reaction = VALUES(reaction), updated_at = CURRENT_TIMESTAMP`,
    [messageId, userId, reaction]
  );

  const [reactionRows] = await pool.query(
    `SELECT reaction, COUNT(*) AS total
     FROM conversation_message_reactions
     WHERE message_id = ?
     GROUP BY reaction`,
    [messageId]
  );

  return reactionRows.map((row) => ({
    reaction: row.reaction,
    total: Number(row.total || 0),
  }));
}

async function clearMessageReaction({ conversationId, messageId, userId }) {
  const [rows] = await pool.query(
    `SELECT id
     FROM conversation_messages
     WHERE id = ? AND conversation_id = ?
     LIMIT 1`,
    [messageId, conversationId]
  );
  if (!rows[0]) {
    return null;
  }

  const canAccess = await userCanAccessConversation({ conversationId, userId });
  if (!canAccess) {
    return false;
  }

  await pool.query(
    `DELETE FROM conversation_message_reactions
     WHERE message_id = ? AND user_id = ?`,
    [messageId, userId]
  );

  const [reactionRows] = await pool.query(
    `SELECT reaction, COUNT(*) AS total
     FROM conversation_message_reactions
     WHERE message_id = ?
     GROUP BY reaction`,
    [messageId]
  );

  return reactionRows.map((row) => ({
    reaction: row.reaction,
    total: Number(row.total || 0),
  }));
}

async function createMessage({
  conversationId,
  senderUserId,
  textContent,
  attachments = [],
  deliveredUserIds = [],
}) {
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    const [participantRows] = await connection.query(
      `SELECT user_id
       FROM conversation_participants
       WHERE conversation_id = ?`,
      [conversationId]
    );
    const participantIds = participantRows.map((row) => Number(row.user_id));
    if (!participantIds.includes(Number(senderUserId))) {
      throw new Error("You cannot send a message in this conversation");
    }

    const [result] = await connection.query(
      `INSERT INTO conversation_messages (conversation_id, sender_user_id, text_content)
       VALUES (?, ?, ?)`,
      [conversationId, senderUserId, textContent || null]
    );

    const messageId = result.insertId;
    const recipientIds = participantIds.filter((participantId) => participantId !== Number(senderUserId));

    if (recipientIds.length > 0) {
      await connection.query(
        `INSERT INTO conversation_message_receipts (message_id, recipient_user_id, sent_at, delivered_at)
         VALUES ?`,
        [
          recipientIds.map((recipientId) => [
            messageId,
            recipientId,
            new Date(),
            deliveredUserIds.includes(recipientId) ? new Date() : null,
          ]),
        ]
      );
    }

    if (attachments.length > 0) {
      await connection.query(
        `INSERT INTO conversation_message_attachments
          (message_id, file_path, original_name, mime_type, file_size, attachment_kind)
         VALUES ?`,
        [
          attachments.map((attachment) => [
            messageId,
            attachment.filePath,
            attachment.originalName,
            attachment.mimeType || null,
            attachment.fileSize || 0,
            normalizeAttachmentKind(attachment.mimeType, attachment.originalName),
          ]),
        ]
      );
    }

    await connection.query(
      `UPDATE conversations
       SET last_message_id = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [messageId, conversationId]
    );

    await connection.query(
      `UPDATE conversation_participants
       SET last_seen_at = CASE WHEN user_id = ? THEN NOW() ELSE last_seen_at END
       WHERE conversation_id = ?`,
      [senderUserId, conversationId]
    );

    await connection.commit();
    return getConversationMessages({ conversationId, userId: senderUserId, limit: 1 }).then((items) => items?.[0] || null);
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

async function markConversationDelivered({ conversationId, userId }) {
  await pool.query(
    `UPDATE conversation_message_receipts receipt
     INNER JOIN conversation_messages msg ON msg.id = receipt.message_id
     SET receipt.delivered_at = COALESCE(receipt.delivered_at, NOW())
     WHERE msg.conversation_id = ?
       AND receipt.recipient_user_id = ?
       AND receipt.delivered_at IS NULL`,
    [conversationId, userId]
  );

  await pool.query(
    `UPDATE conversation_participants
     SET last_seen_at = NOW()
     WHERE conversation_id = ? AND user_id = ?`,
    [conversationId, userId]
  );
}

async function markConversationRead({ conversationId, userId }) {
  await pool.query(
    `UPDATE conversation_message_receipts receipt
     INNER JOIN conversation_messages msg ON msg.id = receipt.message_id
     SET receipt.delivered_at = COALESCE(receipt.delivered_at, NOW()),
         receipt.read_at = COALESCE(receipt.read_at, NOW())
     WHERE msg.conversation_id = ?
       AND receipt.recipient_user_id = ?
       AND receipt.read_at IS NULL`,
    [conversationId, userId]
  );

  await pool.query(
    `UPDATE conversation_participants
     SET last_seen_at = NOW()
     WHERE conversation_id = ? AND user_id = ?`,
    [conversationId, userId]
  );
}

async function deleteMessage({ conversationId, messageId, userId }) {
  const [rows] = await pool.query(
    `SELECT id, sender_user_id
     FROM conversation_messages
     WHERE id = ? AND conversation_id = ?
     LIMIT 1`,
    [messageId, conversationId]
  );

  const message = rows[0] || null;
  if (!message) {
    return null;
  }

  if (Number(message.sender_user_id) !== Number(userId)) {
    return false;
  }

  await pool.query(
    `UPDATE conversation_messages
     SET text_content = NULL,
         deleted_at = NOW(),
         deleted_by_user_id = ?
     WHERE id = ?`,
    [userId, messageId]
  );

  await touchConversationActivity(conversationId);

  const [updatedRows] = await pool.query(
    `SELECT id, conversation_id, sender_user_id, text_content, deleted_at, deleted_by_user_id, created_at, updated_at
     FROM conversation_messages
     WHERE id = ?
     LIMIT 1`,
    [messageId]
  );

  const attachmentMap = await getConversationAttachmentMap([messageId]);
  return {
    ...updatedRows[0],
    attachments: attachmentMap[messageId] || [],
  };
}

module.exports = {
  getAvailableContactsForUser,
  getConversationSummaries,
  getConversationByIdForUser,
  getConversationParticipantIds,
  getRelatedUserIdsForUser,
  getConversationMessages,
  userCanAccessConversation,
  ensureDirectConversation,
  ensureContractConversation,
  createMessage,
  markConversationDelivered,
  markConversationRead,
  deleteMessage,
  upsertMessageReaction,
  clearMessageReaction,
};
